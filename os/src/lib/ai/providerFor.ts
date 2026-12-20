import type { ModelConfig } from "@/lib/ai/router";
import type { ModelProvider } from "@/lib/ai/providers/types";
import { ClaudeCodeCliProvider } from "@/lib/ai/providers/claudeCodeCli";
import { AnthropicProvider } from "@/lib/ai/providers/anthropic";
import { MockProvider } from "@/lib/ai/providers/mock";
import { OpenAICompatibleProvider } from "@/lib/ai/providers/openaiCompatible";
import { CodexCliProvider } from "@/lib/ai/providers/codexCli";

/** The concrete provider for a routed model config. One place, shared by runAgent and callModel. */
export function providerFor(config: ModelConfig): ModelProvider {
  switch (config.provider) {
    case "claude-code-cli":
      return new ClaudeCodeCliProvider();
    case "anthropic":
      return new AnthropicProvider();
    case "codex-cli":
      return new CodexCliProvider();
    case "openrouter":
    case "groq":
    case "gemini":
    case "ollama":
    case "openai":
      return new OpenAICompatibleProvider(config.provider);
    case "mock":
      return new MockProvider();
  }
}

/**
 * Like providerFor, but the model may search and read the public web. Used
 * only by prospecting's web search. Mock stays mock (tests, offline). The
 * OpenAI-compatible providers have no web tools here, so routing research to
 * one fails loudly instead of returning answers made up without a search.
 */
export function webResearchProvider(config: ModelConfig): ModelProvider {
  switch (config.provider) {
    case "claude-code-cli":
      // A real web search takes 3–4 minutes and about $1 of usage for 5 businesses (measured 2026-09-26).
      return new ClaudeCodeCliProvider(undefined, 600_000, undefined, 3, { webTools: true });
    case "anthropic":
      return new AnthropicProvider(undefined, { webTools: true });
    case "codex-cli":
    case "openrouter":
    case "groq":
    case "gemini":
    case "ollama":
    case "openai":
      throw new Error(
        `Web research needs a provider with web search; "${config.provider}" has none here. Route research to claude-code-cli or anthropic.`
      );
    case "mock":
      return new MockProvider();
  }
}
