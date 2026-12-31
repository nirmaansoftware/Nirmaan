import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../db/client";
import { callModel } from "./callModel";
import { MockProvider } from "@/lib/ai/providers/mock";

// Routing env vars on this machine must not change what these tests expect.
const ROUTE_VARS = ["PROVIDER", "ID", "FALLBACK"].map((k) => `AGENCY_OS_MODEL_FIT_CHECK_${k}`);
let savedRouteVars: (string | undefined)[] = [];
beforeEach(() => {
  savedRouteVars = ROUTE_VARS.map((k) => process.env[k]);
  for (const k of ROUTE_VARS) delete process.env[k];
});
afterEach(() => {
  ROUTE_VARS.forEach((k, i) => (savedRouteVars[i] === undefined ? delete process.env[k] : (process.env[k] = savedRouteVars[i])));
});


test("callModel records cache-read and cache-creation tokens in the AiUsage row", async () => {
  const usage = { inputTokens: 4, outputTokens: 812, cacheReadInputTokens: 218_769, cacheCreationInputTokens: 12_480 };
  const { usageId } = await callModel({
    task: "test:cache-tokens",
    taskType: "requirements",
    systemPrompt: "s",
    userPrompt: "u",
    provider: new MockProvider("ok", usage, "claude-sonnet-5-6"),
  });
  try {
    const row = await prisma.aiUsage.findUniqueOrThrow({ where: { id: usageId } });
    assert.equal(row.inputTokens, 4);
    assert.equal(row.outputTokens, 812);
    assert.equal(row.cacheReadInputTokens, 218_769);
    assert.equal(row.cacheCreationInputTokens, 12_480);
    assert.ok(row.latencyMs >= 0);
  } finally {
    await prisma.aiUsage.delete({ where: { id: usageId } });
  }
});

test("callModel stores null cache columns, not 0, when the provider reports no cache fields", async () => {
  const { usageId } = await callModel({
    task: "test:cache-tokens",
    taskType: "requirements",
    systemPrompt: "s",
    userPrompt: "u",
    provider: new MockProvider("ok", { inputTokens: 10, outputTokens: 5 }, "claude-sonnet-5-6"),
  });
  try {
    const row = await prisma.aiUsage.findUniqueOrThrow({ where: { id: usageId } });
    assert.equal(row.cacheReadInputTokens, null);
    assert.equal(row.cacheCreationInputTokens, null);
  } finally {
    await prisma.aiUsage.delete({ where: { id: usageId } });
  }
});

class FailingProvider {
  constructor(private message: string) {}
  async complete(): Promise<never> {
    throw new Error(this.message);
  }
}

async function cleanUp(task: string) {
  await prisma.aiUsage.deleteMany({ where: { task } });
}

test("fit_check routes to Groq first and falls back to Sonnet when Groq fails, logging both attempts", async () => {
  const task = "test:fallback-provider-error";
  const asked: string[] = [];
  try {
    const { completion } = await callModel({
      task,
      taskType: "fit_check",
      systemPrompt: "s",
      userPrompt: "u",
      providerFactory: (c) => {
        asked.push(`${c.provider}:${c.model}`);
        return c.provider === "groq" ? new FailingProvider("429 rate limited") : new MockProvider("fallback ok");
      },
    });
    assert.equal(completion.text, "fallback ok");
    assert.deepEqual(asked, ["groq:openai/gpt-oss-120b", "claude-code-cli:claude-sonnet-5-5"]);
    const rows = await prisma.aiUsage.findMany({ where: { task }, orderBy: { createdAt: "asc" } });
    assert.deepEqual(rows.map((r) => r.success), [false, true]);
    assert.match(rows[0].error ?? "", /429/);
  } finally {
    await cleanUp(task);
  }
});

test("a reply that fails validate moves on to the fallback", async () => {
  const task = "test:fallback-validate";
  try {
    const { completion } = await callModel({
      task,
      taskType: "fit_check",
      systemPrompt: "s",
      userPrompt: "u",
      validate: (text) => {
        if (!text.startsWith("{")) throw new Error("not JSON");
      },
      providerFactory: (c) => new MockProvider(c.provider === "groq" ? "oops" : "{}"),
    });
    assert.equal(completion.text, "{}");
  } finally {
    await cleanUp(task);
  }
});

test("when every model in the chain fails, the last error is thrown", async () => {
  const task = "test:fallback-all-fail";
  try {
    await assert.rejects(
      () =>
        callModel({
          task,
          taskType: "fit_check",
          systemPrompt: "s",
          userPrompt: "u",
          providerFactory: (c) => new FailingProvider(`${c.provider} down`),
        }),
      /claude-code-cli down/
    );
  } finally {
    await cleanUp(task);
  }
});

test("an injected provider gets no fallback", async () => {
  const task = "test:fallback-injected";
  try {
    await assert.rejects(
      () => callModel({ task, taskType: "fit_check", systemPrompt: "s", userPrompt: "u", provider: new FailingProvider("injected down") }),
      /injected down/
    );
    assert.equal(await prisma.aiUsage.count({ where: { task } }), 1);
  } finally {
    await cleanUp(task);
  }
});

test("a mock primary never falls back to a live model", async () => {
  const task = "test:fallback-mock-primary";
  const before = process.env.AGENCY_OS_MODEL_FIT_CHECK_PROVIDER;
  process.env.AGENCY_OS_MODEL_FIT_CHECK_PROVIDER = "mock";
  const asked: string[] = [];
  try {
    await assert.rejects(() =>
      callModel({
        task,
        taskType: "fit_check",
        systemPrompt: "s",
        userPrompt: "u",
        validate: () => {
          throw new Error("not JSON");
        },
        providerFactory: (c) => {
          asked.push(c.provider);
          return new MockProvider("x");
        },
      })
    );
    assert.deepEqual(asked, ["mock"]);
  } finally {
    if (before === undefined) delete process.env.AGENCY_OS_MODEL_FIT_CHECK_PROVIDER;
    else process.env.AGENCY_OS_MODEL_FIT_CHECK_PROVIDER = before;
    await cleanUp(task);
  }
});

test("a failed validation keeps the spent tokens and does not store the reply text", async () => {
  const task = "test:fallback-validate-ledger";
  try {
    await callModel({
      task,
      taskType: "fit_check",
      systemPrompt: "s",
      userPrompt: "u",
      validate: (text) => {
        if (text.includes("Secret Clinic")) throw new Error(`bad JSON near "Secret Clinic"`);
      },
      providerFactory: (c) =>
        c.provider === "groq" ? new MockProvider("Secret Clinic is great", { inputTokens: 100, outputTokens: 50 }, "claude-sonnet-5-6") : new MockProvider("{}"),
    });
    const failed = await prisma.aiUsage.findFirstOrThrow({ where: { task, success: false } });
    assert.equal(failed.inputTokens, 100);
    assert.equal(failed.outputTokens, 50);
    assert.doesNotMatch(failed.error ?? "", /Secret Clinic/);
  } finally {
    await cleanUp(task);
  }
});

test("a provider that cannot be built (e.g. missing key) is recorded, then the fallback runs", async () => {
  const task = "test:fallback-build-error";
  try {
    const { completion } = await callModel({
      task,
      taskType: "fit_check",
      systemPrompt: "s",
      userPrompt: "u",
      providerFactory: (c) => {
        if (c.provider === "groq") throw new Error("GROQ_API_KEY is not set");
        return new MockProvider("ok");
      },
    });
    assert.equal(completion.text, "ok");
    const failed = await prisma.aiUsage.findFirstOrThrow({ where: { task, success: false } });
    assert.match(failed.error ?? "", /GROQ_API_KEY/);
  } finally {
    await cleanUp(task);
  }
});
