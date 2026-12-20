import { test } from "node:test";
import assert from "node:assert/strict";
import { OpenAICompatibleProvider, assertFreeOrAllowed, chatUsage, stripReasoning } from "@/lib/ai/providers/openaiCompatible";

const REQUEST = { systemPrompt: "be brief", userPrompt: "hello", model: "qwen3.5:4b", maxTokens: 100 };

interface Captured {
  url?: string;
  init?: RequestInit;
}

/** A fetch stand-in that records the request and answers with `body`, so no test reaches the network. */
function fakeFetch(body: unknown, status = 200, captured: Captured = {}) {
  return async (url: string, init: RequestInit) => {
    captured.url = url;
    captured.init = init;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
}

const OK = {
  choices: [{ message: { content: "hi there" } }],
  usage: { prompt_tokens: 30, completion_tokens: 5 },
};

test("ollama: calls the local endpoint with no key, sends system and user messages, and reports zero cost", async () => {
  const captured: Captured = {};
  const provider = new OpenAICompatibleProvider("ollama", { env: {}, fetch: fakeFetch(OK, 200, captured) });
  const result = await provider.complete(REQUEST);

  assert.equal(captured.url, "http://localhost:11434/v1/chat/completions");
  const headers = captured.init?.headers as Record<string, string>;
  assert.equal(headers.authorization, undefined);
  const sent = JSON.parse(String(captured.init?.body));
  assert.equal(sent.model, "qwen3.5:4b");
  assert.equal(sent.max_tokens, 100);
  assert.equal(sent.reasoning_effort, "none");
  assert.deepEqual(sent.messages, [
    { role: "system", content: "be brief" },
    { role: "user", content: "hello" },
  ]);
  assert.deepEqual(result, {
    text: "hi there",
    provider: "ollama",
    model: "qwen3.5:4b",
    usage: { inputTokens: 30, outputTokens: 5 },
    costUsd: 0,
  });
});

test("a base-URL override replaces the default and drops a trailing slash", async () => {
  const captured: Captured = {};
  const provider = new OpenAICompatibleProvider("ollama", {
    env: { OLLAMA_BASE_URL: "http://192.168.1.5:11434/v1/" },
    fetch: fakeFetch(OK, 200, captured),
  });
  await provider.complete(REQUEST);
  assert.equal(captured.url, "http://192.168.1.5:11434/v1/chat/completions");
});

test("groq: sends the key as a bearer token and leaves cost unknown", async () => {
  const captured: Captured = {};
  const provider = new OpenAICompatibleProvider("groq", { env: { GROQ_API_KEY: "test-key" }, fetch: fakeFetch(OK, 200, captured) });
  const result = await provider.complete({ ...REQUEST, model: "openai/gpt-oss-120b" });
  assert.equal(captured.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.equal((captured.init?.headers as Record<string, string>).authorization, "Bearer test-key");
  assert.equal(result.costUsd, undefined);
});

test("a provider that needs a key refuses to start without one", () => {
  assert.throws(() => new OpenAICompatibleProvider("gemini", { env: {} }), /GEMINI_API_KEY is not set/);
});

test("openrouter: a free model runs, asks for usage, and keeps the reported cost", async () => {
  const captured: Captured = {};
  const provider = new OpenAICompatibleProvider("openrouter", {
    env: { OPENROUTER_API_KEY: "test-key" },
    fetch: fakeFetch({ ...OK, usage: { ...OK.usage, cost: 0 } }, 200, captured),
  });
  const result = await provider.complete({ ...REQUEST, model: "nvidia/nemotron-3-ultra-550b-a55b:free" });
  assert.deepEqual(JSON.parse(String(captured.init?.body)).usage, { include: true });
  assert.equal(result.costUsd, 0);
});

test("openrouter: a paid model is refused before any request is sent", async () => {
  let called = false;
  const provider = new OpenAICompatibleProvider("openrouter", {
    env: { OPENROUTER_API_KEY: "test-key" },
    fetch: async () => {
      called = true;
      return new Response("{}");
    },
  });
  await assert.rejects(provider.complete({ ...REQUEST, model: "openai/gpt-6.3-astra" }), /not a free model/);
  assert.equal(called, false);
});

test("the free-model guard: openai is always paid; AGENCY_OS_ALLOW_PAID_MODELS=1 lifts both refusals", () => {
  assert.throws(() => assertFreeOrAllowed("openai", "gpt-6-luna", {}), /always paid/);
  assert.doesNotThrow(() => assertFreeOrAllowed("openai", "gpt-6-luna", { AGENCY_OS_ALLOW_PAID_MODELS: "1" }));
  assert.doesNotThrow(() => assertFreeOrAllowed("openrouter", "openai/gpt-6.3-astra", { AGENCY_OS_ALLOW_PAID_MODELS: "1" }));
  assert.doesNotThrow(() => assertFreeOrAllowed("groq", "openai/gpt-oss-120b", {}));
});

test("an HTTP error becomes a clear error, with a rate-limit hint on 429", async () => {
  const provider = new OpenAICompatibleProvider("groq", { env: { GROQ_API_KEY: "k" }, fetch: fakeFetch("slow down", 429) });
  await assert.rejects(provider.complete(REQUEST), /HTTP 429 \(rate limit.*slow down/);
});

test("an unreachable Ollama says how to start it", async () => {
  const provider = new OpenAICompatibleProvider("ollama", {
    env: {},
    fetch: async () => {
      throw new TypeError("fetch failed");
    },
  });
  await assert.rejects(provider.complete(REQUEST), /could not be reached: fetch failed.*ollama serve/);
});

test("an empty answer is an error, not an empty success", async () => {
  const provider = new OpenAICompatibleProvider("ollama", { env: {}, fetch: fakeFetch({ choices: [{ message: { content: null } }] }) });
  await assert.rejects(provider.complete(REQUEST), /returned no text/);
});

test("reasoning effort: OLLAMA_REASONING_EFFORT overrides, \"model\" sends none, other endpoints send none by default", async () => {
  const sentBody = async (endpoint: "ollama" | "groq", env: Record<string, string>) => {
    const captured: Captured = {};
    await new OpenAICompatibleProvider(endpoint, { env, fetch: fakeFetch(OK, 200, captured) }).complete(REQUEST);
    return JSON.parse(String(captured.init?.body));
  };
  assert.equal((await sentBody("ollama", { OLLAMA_REASONING_EFFORT: "low" })).reasoning_effort, "low");
  assert.equal("reasoning_effort" in (await sentBody("ollama", { OLLAMA_REASONING_EFFORT: "model" })), false);
  assert.equal("reasoning_effort" in (await sentBody("groq", { GROQ_API_KEY: "k" })), false);
  assert.equal((await sentBody("groq", { GROQ_API_KEY: "k", GROQ_REASONING_EFFORT: "high" })).reasoning_effort, "high");
});

test("an empty answer cut off by the token limit says the model ran out of tokens", async () => {
  const provider = new OpenAICompatibleProvider("ollama", {
    env: {},
    fetch: fakeFetch({ choices: [{ finish_reason: "length", message: { content: "" } }] }),
  });
  await assert.rejects(provider.complete(REQUEST), /used all 100 tokens before answering/);
});

test("content given as parts is joined into one text", async () => {
  const provider = new OpenAICompatibleProvider("ollama", {
    env: {},
    fetch: fakeFetch({ choices: [{ message: { content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] } }] }),
  });
  assert.equal((await provider.complete(REQUEST)).text, "ab");
});

test("chatUsage splits cached tokens out of prompt tokens and never guesses missing counts", () => {
  assert.deepEqual(chatUsage({ prompt_tokens: 100, completion_tokens: 10, prompt_tokens_details: { cached_tokens: 60 } }), {
    inputTokens: 40,
    outputTokens: 10,
    cacheReadInputTokens: 60,
  });
  assert.equal(chatUsage({ completion_tokens: 10 }), undefined);
  assert.equal(chatUsage(undefined), undefined);
});

test("stripReasoning removes a leading <think> or <thought> block and nothing else", () => {
  assert.equal(stripReasoning("<thought>* site means website</thought>WEBSITE"), "WEBSITE");
  assert.equal(stripReasoning("  <think>\nhmm\n</think>\n\nAPP"), "APP");
  assert.equal(stripReasoning("Use <think> tags like this: <think>x</think>"), "Use <think> tags like this: <think>x</think>");
  assert.equal(stripReasoning("plain"), "plain");
});

test("a reply that is only reasoning counts as no text", async () => {
  const provider = new OpenAICompatibleProvider("ollama", {
    env: {},
    fetch: fakeFetch({ choices: [{ finish_reason: "length", message: { content: "<think>still going</think>" } }] }),
  });
  await assert.rejects(provider.complete(REQUEST), /used all 100 tokens/);
});
