import { test } from "node:test";
import assert from "node:assert/strict";
import { providerFor, webResearchProvider } from "@/lib/ai/providerFor";
import { OpenAICompatibleProvider } from "@/lib/ai/providers/openaiCompatible";
import { MockProvider } from "@/lib/ai/providers/mock";
import { resolveModel } from "@/lib/ai/router";

test("providerFor gives the OpenAI-compatible provider for ollama", () => {
  assert.ok(providerFor({ provider: "ollama", model: "qwen3.5:4b", maxTokens: 100 }) instanceof OpenAICompatibleProvider);
  assert.ok(providerFor({ provider: "mock", model: "x", maxTokens: 100 }) instanceof MockProvider);
});

test("web research refuses a provider without web search instead of answering unsearched", () => {
  assert.throws(() => webResearchProvider({ provider: "ollama", model: "qwen3.5:4b", maxTokens: 100 }), /needs a provider with web search/);
});

test("routing overrides accept a new provider with its model, and reject a typo or a missing model", () => {
  const key = "AGENCY_OS_MODEL_CLASSIFICATION_PROVIDER";
  const idKey = "AGENCY_OS_MODEL_CLASSIFICATION_ID";
  const before = { provider: process.env[key], id: process.env[idKey] };
  try {
    process.env[key] = "ollama";
    process.env[idKey] = "qwen3.5:4b";
    assert.deepEqual(
      { provider: resolveModel("classification").provider, model: resolveModel("classification").model },
      { provider: "ollama", model: "qwen3.5:4b" }
    );
    process.env[key] = "olama";
    assert.throws(() => resolveModel("classification"), /not a known provider/);
    process.env[key] = "ollama";
    delete process.env[idKey];
    assert.throws(() => resolveModel("classification"), /needs a model too/);
  } finally {
    for (const [k, v] of [
      [key, before.provider],
      [idKey, before.id],
    ] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
