/**
 * Provider-agnostic model routing (see /docs/history/agency-os-plan.md Section K:
 * "Model routing abstraction, not a hardcoded provider"). Nothing outside
 * this file should hardcode a model id or provider name — agents ask for a
 * TaskType and get back whatever this file currently maps it to.
 *
 * Default provider is "claude-code-cli" (src/lib/ai/providers/claudeCodeCli.ts):
 * it shells out to the founder's own `claude` CLI, billed against their
 * existing Claude subscription rather than a separate metered API budget
 * they explicitly don't want to fund. "anthropic" (the raw API,
 * src/lib/ai/providers/anthropic.ts) still exists and still works if that
 * tradeoff ever changes, but nothing routes to it by default.
 *
 * Other models: GPT on a ChatGPT plan through providers/codexCli.ts, and
 * OpenAI, Gemini and open models (OpenRouter, Groq, a local Ollama) through
 * providers/openaiCompatible.ts. No default routes to
 * them except fit_check, which moved to Groq on the founder's yes after
 * docs/ai/2026-12-20-fit-check-comparison.md. Any other task type moves only by
 * an override, after an eval shows the model is good enough for it. Free
 * models only, unless AGENCY_OS_ALLOW_PAID_MODELS=1.
 *
 * Fallbacks: a task type may list tested fallback models, tried in order when
 * the primary fails (callModel). Never list a model that has not passed the
 * task's eval.
 *
 * Defaults can be overridden per task type via environment variables:
 *   AGENCY_OS_MODEL_<TASKTYPE>_PROVIDER=claude-code-cli|anthropic|codex-cli|openrouter|groq|gemini|ollama|openai|mock
 *   AGENCY_OS_MODEL_<TASKTYPE>_ID=<model id>
 *   AGENCY_OS_MODEL_<TASKTYPE>_FALLBACK=<provider>:<model id>,...  (or "none")
 */

export type ModelProviderName =
  | "claude-code-cli"
  | "anthropic"
  | "codex-cli"
  | "openrouter"
  | "groq"
  | "gemini"
  | "ollama"
  | "openai"
  | "mock";

export const MODEL_PROVIDER_NAMES: readonly ModelProviderName[] = [
  "claude-code-cli",
  "anthropic",
  "codex-cli",
  "openrouter",
  "groq",
  "gemini",
  "ollama",
  "openai",
  "mock",
];

export type TaskType =
  | "requirements" // Product Manager, Business Analyst
  | "classification" // cheap routing/triage decisions
  | "content" // Content Strategist, Technical Writer, Brand
  | "architecture" // Principal Architect, complex reasoning
  | "code" // Frontend/Backend/Database Engineers
  | "research" // Market Research, search-capable work
  | "fit_check"; // prospect fit check (prospecting/audit.ts), high volume

/** Every task type, for listings such as the AI usage page. */
export const TASK_TYPES: readonly TaskType[] = ["classification", "requirements", "content", "research", "code", "architecture", "fit_check"];

export interface ModelConfig {
  provider: ModelProviderName;
  model: string;
  maxTokens: number;
}

// Model ids per Claude's currently available family. Change here, not at
// call sites, when models change — that's the entire point of routing
// through this file.
const DEFAULT_ROUTES: Record<TaskType, ModelConfig> = {
  requirements: { provider: "claude-code-cli", model: "claude-sonnet-5-6", maxTokens: 4096 },
  classification: { provider: "claude-code-cli", model: "claude-haiku-4-5-20251001", maxTokens: 1024 },
  content: { provider: "claude-code-cli", model: "claude-sonnet-5-6", maxTokens: 4096 },
  architecture: { provider: "claude-code-cli", model: "claude-opus-5-6", maxTokens: 8192 },
  code: { provider: "claude-code-cli", model: "claude-sonnet-5-6", maxTokens: 8192 },
  research: { provider: "claude-code-cli", model: "claude-sonnet-5-6", maxTokens: 4096 },
  // 45/45 on the fit-check eval, no false claims, 1.6 s median; Groq account
  // has Zero Data Retention on (founder's yes, 2026-12-20).
  fit_check: { provider: "groq", model: "openai/gpt-oss-120b", maxTokens: 4096 },
};

// Tried in order when the primary fails. Only models that passed the task's eval.
const DEFAULT_FALLBACKS: Partial<Record<TaskType, ModelConfig[]>> = {
  fit_check: [{ provider: "claude-code-cli", model: "claude-sonnet-5-5", maxTokens: 4096 }],
};

function parseProvider(value: string, envName: string): ModelProviderName {
  if (!(MODEL_PROVIDER_NAMES as readonly string[]).includes(value)) {
    throw new Error(`${envName}: "${value}" is not a known provider. Use one of: ${MODEL_PROVIDER_NAMES.join(", ")}.`);
  }
  return value as ModelProviderName;
}

function envOverride(taskType: TaskType): Partial<ModelConfig> {
  const key = taskType.toUpperCase();
  const provider = process.env[`AGENCY_OS_MODEL_${key}_PROVIDER`];
  const model = process.env[`AGENCY_OS_MODEL_${key}_ID`];
  const override: Partial<ModelConfig> = {};
  if (provider) {
    // A typo must fail loudly, not fall through to the mock provider.
    if (!(MODEL_PROVIDER_NAMES as readonly string[]).includes(provider)) {
      throw new Error(
        `AGENCY_OS_MODEL_${key}_PROVIDER="${provider}" is not a known provider. Use one of: ${MODEL_PROVIDER_NAMES.join(", ")}.`
      );
    }
    // Without an id the task's default model id is kept, so the new provider
    // must speak it: Claude for Claude, anything for the mock.
    const claude = ["claude-code-cli", "anthropic"];
    const keepsDefaultId = provider === "mock" || (claude.includes(provider) && claude.includes(DEFAULT_ROUTES[taskType].provider));
    if (!model && !keepsDefaultId) {
      throw new Error(
        `AGENCY_OS_MODEL_${key}_PROVIDER="${provider}" needs a model too: set AGENCY_OS_MODEL_${key}_ID (e.g. qwen3.5:4b for ollama).`
      );
    }
    override.provider = provider as ModelProviderName;
  }
  if (model) override.model = model;
  return override;
}

/**
 * The fallback chain for a task type: AGENCY_OS_MODEL_<TYPE>_FALLBACK if set
 * ("none" for no fallback), otherwise the defaults above.
 */
export function resolveFallbacks(taskType: TaskType): ModelConfig[] {
  const envName = `AGENCY_OS_MODEL_${taskType.toUpperCase()}_FALLBACK`;
  const raw = process.env[envName]?.trim();
  const maxTokens = DEFAULT_ROUTES[taskType]?.maxTokens ?? 4096;
  if (!raw) return DEFAULT_FALLBACKS[taskType] ?? [];
  if (raw === "none") return [];
  return raw.split(",").map((entry) => {
    const item = entry.trim();
    const colon = item.indexOf(":");
    if (colon <= 0 || colon === item.length - 1) {
      throw new Error(`${envName}: "${item}" must be <provider>:<model id>.`);
    }
    return { provider: parseProvider(item.slice(0, colon), envName), model: item.slice(colon + 1), maxTokens };
  });
}

export function resolveModel(taskType: TaskType, overrides?: Partial<ModelConfig>): ModelConfig {
  const base = DEFAULT_ROUTES[taskType];
  if (!base) {
    throw new Error(`No model route configured for task type "${taskType}".`);
  }
  return { ...base, ...envOverride(taskType), ...overrides };
}
