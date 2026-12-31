import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { resolveFallbacks, resolveModel, TASK_TYPES } from "./router";

// Routing env vars on this machine must not change what these tests expect.
const ROUTE_VARS = TASK_TYPES.flatMap((t) => ["PROVIDER", "ID", "FALLBACK"].map((k) => `AGENCY_OS_MODEL_${t.toUpperCase()}_${k}`));
let savedRouteVars: (string | undefined)[] = [];
beforeEach(() => {
  savedRouteVars = ROUTE_VARS.map((k) => process.env[k]);
  for (const k of ROUTE_VARS) delete process.env[k];
});
afterEach(() => {
  ROUTE_VARS.forEach((k, i) => (savedRouteVars[i] === undefined ? delete process.env[k] : (process.env[k] = savedRouteVars[i])));
});


const KEY = "AGENCY_OS_MODEL_FIT_CHECK_FALLBACK";

function withEnv(value: string | undefined, fn: () => void) {
  const before = process.env[KEY];
  if (value === undefined) delete process.env[KEY];
  else process.env[KEY] = value;
  try {
    fn();
  } finally {
    if (before === undefined) delete process.env[KEY];
    else process.env[KEY] = before;
  }
}

test("fit_check defaults to Groq gpt-oss-120b with Sonnet as the fallback", () => {
  withEnv(undefined, () => {
    const primary = resolveModel("fit_check");
    assert.equal(`${primary.provider}:${primary.model}`, "groq:openai/gpt-oss-120b");
    assert.deepEqual(resolveFallbacks("fit_check").map((c) => `${c.provider}:${c.model}`), ["claude-code-cli:claude-sonnet-5-5"]);
  });
});

test("task types without listed fallbacks have none", () => {
  assert.deepEqual(resolveFallbacks("code"), []);
});

test("the fallback env var replaces the chain, accepts none, and rejects a bad entry", () => {
  withEnv("ollama:qwen3.5:4b, codex-cli:gpt-6-luna", () => {
    assert.deepEqual(resolveFallbacks("fit_check").map((c) => `${c.provider}:${c.model}`), ["ollama:qwen3.5:4b", "codex-cli:gpt-6-luna"]);
  });
  withEnv("none", () => assert.deepEqual(resolveFallbacks("fit_check"), []));
  withEnv("olama:x", () => assert.throws(() => resolveFallbacks("fit_check"), /not a known provider/));
  withEnv("groq", () => assert.throws(() => resolveFallbacks("fit_check"), /<provider>:<model id>/));
});

test("switching fit_check to a Claude provider needs a Claude model id", () => {
  const key = "AGENCY_OS_MODEL_FIT_CHECK_PROVIDER";
  const before = process.env[key];
  process.env[key] = "anthropic";
  try {
    assert.throws(() => resolveModel("fit_check"), /needs a model too/);
  } finally {
    if (before === undefined) delete process.env[key];
    else process.env[key] = before;
  }
});

test("TASK_TYPES lists every routed task type", () => {
  for (const t of TASK_TYPES) assert.ok(resolveModel(t));
  assert.ok(TASK_TYPES.includes("fit_check"));
});

test("every Claude default route pins the model it names", () => {
  const expected: Record<string, string> = {
    classification: "claude-haiku-5-5",
    requirements: "claude-sonnet-5-6",
    content: "claude-sonnet-5-6",
    code: "claude-sonnet-5-6",
    research: "claude-sonnet-5-6",
    architecture: "claude-opus-5-6",
  };
  for (const [taskType, model] of Object.entries(expected)) {
    assert.equal(resolveModel(taskType as Parameters<typeof resolveModel>[0]).model, model, taskType);
  }
});
