import type { CompletionRequest, CompletionResult, ModelProvider, TokenUsage } from "@/lib/ai/providers/types";

/**
 * One provider for every service that speaks OpenAI's chat-completions
 * format: OpenRouter (hundreds of closed and open models, some free), Groq
 * and Google's Gemini API (free tiers), Ollama (open models on this
 * machine), and OpenAI itself. Plain fetch, no SDK.
 *
 * Free first: OpenRouter accepts only models whose id ends in ":free", and
 * OpenAI (always paid) is refused, unless AGENCY_OS_ALLOW_PAID_MODELS=1.
 * Groq and Gemini stay free while their accounts have no billing set up;
 * this code cannot see that, so keep billing off on those accounts.
 *
 * Privacy: free cloud tiers may use prompts to improve their models. Route
 * only work with no client, prospect or personal data to them. See
 * docs/ai/model-routing.md.
 */

/** The environment, or a plain object standing in for it in tests. */
type EnvVars = Record<string, string | undefined>;

export type OpenAICompatibleEndpoint = "openrouter" | "groq" | "gemini" | "ollama" | "openai";

interface EndpointSpec {
  baseUrl: string;
  /** Environment variable holding the API key; undefined when none is needed (Ollama). */
  keyEnv?: string;
  /** Environment variable that overrides baseUrl. */
  urlEnv: string;
  /** True when every call costs money (refused without AGENCY_OS_ALLOW_PAID_MODELS=1). */
  alwaysPaid?: boolean;
  timeoutMs: number;
  /** reasoning_effort sent when <ENDPOINT>_REASONING_EFFORT is unset; undefined sends none (the model's own default). */
  defaultReasoningEffort?: string;
}

export const ENDPOINTS: Record<OpenAICompatibleEndpoint, EndpointSpec> = {
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", keyEnv: "OPENROUTER_API_KEY", urlEnv: "OPENROUTER_BASE_URL", timeoutMs: 180_000 },
  groq: { baseUrl: "https://api.groq.com/openai/v1", keyEnv: "GROQ_API_KEY", urlEnv: "GROQ_BASE_URL", timeoutMs: 120_000 },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    keyEnv: "GEMINI_API_KEY",
    urlEnv: "GEMINI_BASE_URL",
    timeoutMs: 180_000,
  },
  // A small model on an 8 GB laptop can take minutes for a long answer, and a
  // thinking model (Qwen3.5) spends hundreds of tokens reasoning before a
  // one-word reply, so thinking is off unless OLLAMA_REASONING_EFFORT says
  // otherwise (measured 2026-12-20: 466 tokens with, 2 without, same answer).
  ollama: { baseUrl: "http://localhost:11434/v1", urlEnv: "OLLAMA_BASE_URL", timeoutMs: 600_000, defaultReasoningEffort: "none" },
  openai: { baseUrl: "https://api.openai.com/v1", keyEnv: "OPENAI_API_KEY", urlEnv: "OPENAI_BASE_URL", alwaysPaid: true, timeoutMs: 180_000 },
};

export function paidModelsAllowed(env: EnvVars = process.env): boolean {
  return env.AGENCY_OS_ALLOW_PAID_MODELS === "1";
}

/** Throws when this endpoint and model would cost money and paid models are not switched on. */
export function assertFreeOrAllowed(endpoint: OpenAICompatibleEndpoint, model: string, env: EnvVars = process.env): void {
  if (paidModelsAllowed(env)) return;
  if (ENDPOINTS[endpoint].alwaysPaid) {
    throw new Error(
      `The "${endpoint}" provider is always paid. Set AGENCY_OS_ALLOW_PAID_MODELS=1 only after the founder approves the spend.`
    );
  }
  if (endpoint === "openrouter" && !model.endsWith(":free")) {
    throw new Error(
      `OpenRouter model "${model}" is not a free model (free ids end in ":free"). Pick a free one, or set AGENCY_OS_ALLOW_PAID_MODELS=1 after the founder approves the spend.`
    );
  }
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

interface ChatCompletionResponse {
  model?: string;
  choices?: { finish_reason?: string; message?: { content?: string | { type?: string; text?: string }[] | null } }[];
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    /** OpenRouter's own reported USD cost for the call. */
    cost?: number;
  };
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/**
 * Maps chat-completions usage to TokenUsage. prompt_tokens includes cached
 * tokens; TokenUsage.inputTokens is uncached only, so the cached part is
 * split out when reported. Missing counts mean no usage, never a guessed 0.
 */
export function chatUsage(usage: ChatCompletionResponse["usage"]): TokenUsage | undefined {
  const prompt = count(usage?.prompt_tokens);
  const completion = count(usage?.completion_tokens);
  if (prompt === undefined || completion === undefined) return undefined;
  const cached = count(usage?.prompt_tokens_details?.cached_tokens);
  if (cached !== undefined && cached <= prompt) {
    return { inputTokens: prompt - cached, outputTokens: completion, cacheReadInputTokens: cached };
  }
  return { inputTokens: prompt, outputTokens: completion };
}

/**
 * Some open models put their reasoning in the answer itself, as a leading
 * <think>…</think> (DeepSeek, Qwen) or <thought>…</thought> (Gemma on the
 * Gemini API) block. Only a block at the very start is removed.
 */
export function stripReasoning(text: string): string {
  return text.replace(/^\s*<(think|thought)>[\s\S]*?<\/\1>\s*/, "");
}

function messageText(content: string | { type?: string; text?: string }[] | null | undefined): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => (typeof part.text === "string" ? part.text : "")).join("");
  return "";
}

export class OpenAICompatibleProvider implements ModelProvider {
  private baseUrl: string;
  private apiKey?: string;
  private fetchFn: FetchLike;
  private timeoutMs: number;
  private env: EnvVars;
  private reasoningEffort?: string;

  constructor(
    private endpoint: OpenAICompatibleEndpoint,
    /** Tests inject fetch and env so they never reach the network or read the real environment. */
    options: { fetch?: FetchLike; env?: EnvVars; timeoutMs?: number } = {}
  ) {
    const spec = ENDPOINTS[endpoint];
    this.env = options.env ?? process.env;
    this.baseUrl = (this.env[spec.urlEnv] || spec.baseUrl).replace(/\/+$/, "");
    this.fetchFn = options.fetch ?? fetch;
    this.timeoutMs = options.timeoutMs ?? spec.timeoutMs;
    // "model" means send nothing and let the model decide.
    const effort = this.env[`${endpoint.toUpperCase()}_REASONING_EFFORT`] ?? spec.defaultReasoningEffort;
    this.reasoningEffort = effort && effort !== "model" ? effort : undefined;
    if (spec.keyEnv) {
      const key = this.env[spec.keyEnv];
      if (!key) {
        throw new Error(`${spec.keyEnv} is not set. Put it in os/.env.local before routing a task to the "${endpoint}" provider.`);
      }
      this.apiKey = key;
    }
  }

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    assertFreeOrAllowed(this.endpoint, req.model, this.env);

    const headers: Record<string, string> = { "content-type": "application/json" };
    if (this.apiKey) headers.authorization = `Bearer ${this.apiKey}`;
    if (this.endpoint === "openrouter") headers["x-title"] = "Nirmaan OS";

    const body: Record<string, unknown> = {
      model: req.model,
      max_tokens: req.maxTokens,
      messages: [
        { role: "system", content: req.systemPrompt },
        { role: "user", content: req.userPrompt },
      ],
    };
    if (this.reasoningEffort) body.reasoning_effort = this.reasoningEffort;
    // Ask OpenRouter to report the real cost of each call.
    if (this.endpoint === "openrouter") body.usage = { include: true };

    let response: Response;
    try {
      response = await this.fetchFn(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const hint = this.endpoint === "ollama" ? " Is Ollama running (ollama serve) with the model pulled?" : "";
      throw new Error(`The "${this.endpoint}" provider could not be reached: ${reason}.${hint}`);
    }

    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 500);
      const hint = response.status === 429 ? " (rate limit: the free tier's quota is used up for now)" : "";
      throw new Error(`The "${this.endpoint}" provider returned HTTP ${response.status}${hint}: ${detail}`);
    }

    const data = (await response.json()) as ChatCompletionResponse;
    const choice = data.choices?.[0];
    const text = stripReasoning(messageText(choice?.message?.content));
    if (!text) {
      const why =
        choice?.finish_reason === "length"
          ? ` It used all ${req.maxTokens} tokens before answering (a thinking model reasons first): raise maxTokens or lower ${this.endpoint.toUpperCase()}_REASONING_EFFORT.`
          : "";
      throw new Error(`The "${this.endpoint}" provider returned no text for model "${req.model}".${why}`);
    }

    const result: CompletionResult = {
      text,
      provider: this.endpoint,
      model: req.model,
      usage: chatUsage(data.usage),
    };
    // A local model costs nothing; OpenRouter reports its own cost (0 for ":free" models).
    if (this.endpoint === "ollama") result.costUsd = 0;
    else if (this.endpoint === "openrouter" && typeof data.usage?.cost === "number" && data.usage.cost >= 0) result.costUsd = data.usage.cost;
    return result;
  }
}
