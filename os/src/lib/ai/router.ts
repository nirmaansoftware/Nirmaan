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
 * them: a task type moves only by an override, after an eval shows the model
 * is good enough for it. Free models only, unless AGENCY_OS_ALLOW_PAID_MODELS=1.
 *
 * Defaults can be overridden per task type via environment variables:
 *   AGENCY_OS_MODEL_<TASKTYPE>_PROVIDER=claude-code-cli|anthropic|codex-cli|openrouter|groq|gemini|ollama|openai|mock
 *   AGENCY_OS_MODEL_<TASKTYPE>_ID=<model id>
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
  | "research"; // Market Research, search-capable work

export interface ModelConfig {
  provider: ModelProviderName;
  model: string;
  maxTokens: number;
}

// Model ids per Claude's currently available family. Change here, not at
// call sites, when models change — that's the entire point of routing
// through this file.
const DEFAULT_ROUTES: Record<TaskType, ModelConfig> = {
  requirements: { provider: "claude-code-cli", model: "claude-sonnet-5", maxTokens: 4096 },
  classification: { provider: "claude-code-cli", model: "claude-haiku-4-5-20251001", maxTokens: 1024 },
  content: { provider: "claude-code-cli", model: "claude-sonnet-5", maxTokens: 4096 },
  architecture: { provider: "claude-code-cli", model: "claude-opus-5", maxTokens: 8192 },
  code: { provider: "claude-code-cli", model: "claude-sonnet-5", maxTokens: 8192 },
  research: { provider: "claude-code-cli", model: "claude-sonnet-5", maxTokens: 4096 },
};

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
    // The default model ids are Claude's; any other provider needs its own.
    if (!model && !["claude-code-cli", "anthropic", "mock"].includes(provider)) {
      throw new Error(
        `AGENCY_OS_MODEL_${key}_PROVIDER="${provider}" needs a model too: set AGENCY_OS_MODEL_${key}_ID (e.g. qwen3.5:4b for ollama).`
      );
    }
    override.provider = provider as ModelProviderName;
  }
  if (model) override.model = model;
  return override;
}

export function resolveModel(taskType: TaskType, overrides?: Partial<ModelConfig>): ModelConfig {
  const base = DEFAULT_ROUTES[taskType];
  if (!base) {
    throw new Error(`No model route configured for task type "${taskType}".`);
  }
  return { ...base, ...envOverride(taskType), ...overrides };
}
