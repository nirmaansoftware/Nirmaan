import { prisma } from "../db/client";
import { resolveFallbacks, resolveModel, type TaskType, type ModelConfig } from "@/lib/ai/router";
import { estimateCostUsd } from "@/lib/ai/costs/estimateCost";
import { redactSecrets } from "../security/redact";
import type { CompletionResult, ModelProvider } from "@/lib/ai/providers/types";
import { providerFor } from "@/lib/ai/providerFor";

/**
 * The metered way to call a model. Every call through here writes one
 * AiUsage row (success or failure) with model, tokens (cache reads and
 * writes included when the provider reports them), cost, latency and
 * what it was for, so "what does AI cost us, per task and per project?"
 * is a query instead of a guess. See /docs/ai/ai-cost-governance.md.
 *
 * Cost source, in order of trust: REPORTED by the provider, ESTIMATED from
 * real token counts and pricing.ts, or UNKNOWN (never a made-up number).
 */
export interface CallModelInput {
  /** What the call is for, e.g. "discovery". Used for cost reporting. */
  task: string;
  taskType: TaskType;
  agentSlug?: string;
  systemPrompt: string;
  userPrompt: string;
  leadId?: string;
  projectId?: string;
  prospectId?: string;
  /** Tests inject a provider; production uses the model router's choice. An injected provider gets no fallbacks. */
  provider?: ModelProvider;
  modelOverrides?: Partial<ModelConfig>;
  /**
   * Throws if the reply is unusable (e.g. not the JSON the caller needs). A
   * reply that fails it counts as a failed call, so the next fallback is tried.
   */
  validate?: (text: string) => void;
  /** Tests only: replaces providerFor() when building fallback providers. */
  providerFactory?: (config: ModelConfig) => ModelProvider;
}

export interface CallModelResult {
  completion: CompletionResult;
  usageId: string;
}

/**
 * Calls the routed model; if it fails (or its reply fails `validate`), tries
 * the task type's fallbacks in order. Every attempt writes its own AiUsage row.
 * Only a model failure moves on to the next model: a failed ledger write is
 * thrown as is, and a mock primary never falls back to a live model.
 */
export async function callModel(input: CallModelInput): Promise<CallModelResult> {
  const primary = resolveModel(input.taskType, input.modelOverrides);
  if (input.provider) return unwrap(() => attempt(input, primary, () => input.provider!));
  const chain = primary.provider === "mock" ? [primary] : [primary, ...resolveFallbacks(input.taskType)];
  const make = input.providerFactory ?? providerFor;
  let lastError: unknown;
  for (const config of chain) {
    try {
      return await attempt(input, config, () => make(config));
    } catch (err) {
      if (!(err instanceof ModelAttemptFailed)) throw err;
      lastError = err.cause;
    }
  }
  throw lastError;
}

/** A model failed (or its reply was unusable), so the next model may be tried. */
class ModelAttemptFailed extends Error {
  constructor(readonly cause: unknown) {
    super("model attempt failed");
  }
}

async function unwrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw err instanceof ModelAttemptFailed ? err.cause : err;
  }
}

async function attempt(input: CallModelInput, config: ModelConfig, makeProvider: () => ModelProvider): Promise<CallModelResult> {
  const started = Date.now();
  const context = { task: input.task, agentSlug: input.agentSlug, leadId: input.leadId, projectId: input.projectId, prospectId: input.prospectId };

  let completion: CompletionResult;
  try {
    // Built here so a missing key or bad config is recorded like any other failure.
    completion = await makeProvider().complete({
      systemPrompt: input.systemPrompt,
      userPrompt: input.userPrompt,
      model: config.model,
      maxTokens: config.maxTokens,
    });
  } catch (err) {
    await prisma.aiUsage.create({
      data: {
        ...context,
        provider: config.provider,
        model: config.model,
        costSource: "UNKNOWN",
        latencyMs: Date.now() - started,
        success: false,
        error: redactSecrets(err instanceof Error ? err.message : String(err)).slice(0, 1000),
      },
    });
    throw new ModelAttemptFailed(err);
  }

  const cost = costOf(completion);
  const spent = {
    ...context,
    provider: completion.provider,
    model: completion.model,
    inputTokens: completion.usage?.inputTokens,
    outputTokens: completion.usage?.outputTokens,
    cacheReadInputTokens: completion.usage?.cacheReadInputTokens,
    cacheCreationInputTokens: completion.usage?.cacheCreationInputTokens,
    costUsd: cost.usd,
    costSource: cost.source,
  };

  if (input.validate) {
    try {
      input.validate(completion.text);
    } catch (err) {
      // The tokens were spent, so they are recorded. The error text is not: a
      // parse error can quote the reply, and the ledger is readable more widely
      // than the data the reply is about.
      await prisma.aiUsage.create({
        data: { ...spent, latencyMs: Date.now() - started, success: false, error: "Reply failed the caller's validation (unusable output)." },
      });
      throw new ModelAttemptFailed(err);
    }
  }

  const row = await prisma.aiUsage.create({ data: { ...spent, latencyMs: Date.now() - started, success: true } });
  return { completion, usageId: row.id };
}

function costOf(c: CompletionResult): { usd: number | null; source: "REPORTED" | "ESTIMATED" | "UNKNOWN" } {
  if (typeof c.costUsd === "number") return { usd: c.costUsd, source: "REPORTED" };
  if (c.usage) {
    const est = estimateCostUsd(c.model, c.usage);
    if (est.priced) return { usd: est.usd, source: "ESTIMATED" };
  }
  return { usd: null, source: "UNKNOWN" };
}
