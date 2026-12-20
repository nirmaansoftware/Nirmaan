import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CodexCliProvider, CODEX_DISABLED_FEATURES, codexPrompt, parseCodexJsonl } from "@/lib/ai/providers/codexCli";

const REQUEST = { systemPrompt: "You classify leads.", userPrompt: "A dentist wants a site.", model: "gpt-6-luna", maxTokens: 100 };

/** A real `codex exec --json` transcript shape (codex-cli 0.179.0), trimmed. */
const TRANSCRIPT = [
  "Reading additional input from stdin...",
  '{"type":"thread.started","thread_id":"t1"}',
  '{"type":"turn.started"}',
  '{"type":"item.completed","item":{"id":"item_0","type":"error","message":"Code Mode is unavailable","severity":"warning"}}',
  '{"type":"item.completed","item":{"id":"item_1","type":"agent_message","text":"WEBSITE","phase":"final_answer"}}',
  '{"type":"turn.completed","usage":{"input_tokens":14687,"cached_input_tokens":9984,"output_tokens":5,"reasoning_output_tokens":0}}',
].join("\n");

test("complete() runs codex locked down, sends both prompts on stdin, and parses answer and usage", async () => {
  let seen: { cmd: string; args: string[]; cwd: string; input?: string } | undefined;
  const provider = new CodexCliProvider("codex", 1000, async (cmd, args, opts) => {
    seen = { cmd, args, cwd: opts.cwd, input: opts.input };
    return { exitCode: 0, stdout: TRANSCRIPT, stderr: "", timedOut: false, truncated: false };
  });
  const result = await provider.complete(REQUEST);

  assert.deepEqual(result, {
    text: "WEBSITE",
    provider: "codex-cli",
    model: "gpt-6-luna",
    usage: { inputTokens: 4703, outputTokens: 5, cacheReadInputTokens: 9984 },
  });
  assert.ok(seen);
  for (const flag of ["--ephemeral", "--ignore-user-config", "--ignore-rules", "--json"]) assert.ok(seen.args.includes(flag), flag);
  assert.equal(seen.args[seen.args.indexOf("--sandbox") + 1], "read-only");
  assert.equal(seen.args[seen.args.indexOf("--model") + 1], "gpt-6-luna");
  for (const feature of CODEX_DISABLED_FEATURES) {
    assert.ok(seen.args.some((a, i) => a === "--disable" && seen!.args[i + 1] === feature), `${feature} not disabled`);
  }
  assert.equal(seen.args.at(-1), "-");
  assert.equal(seen.input, codexPrompt(REQUEST));
  assert.match(seen.input!, /You classify leads\.[\s\S]*A dentist wants a site\./);
  // The per-call folder is removed afterwards.
  assert.equal(existsSync(seen.cwd), false);
});

test("a non-zero exit says to sign in, and the folder is still removed", async () => {
  let cwd = "";
  const provider = new CodexCliProvider("codex", 1000, async (_c, _a, opts) => {
    cwd = opts.cwd;
    return { exitCode: 1, stdout: "", stderr: "Not logged in", timedOut: false, truncated: false };
  });
  await assert.rejects(provider.complete(REQUEST), /codex login.*Not logged in/);
  assert.equal(existsSync(cwd), false);
});

test("a timeout is reported as one", async () => {
  const provider = new CodexCliProvider("codex", 5, async () => ({ exitCode: null, stdout: "", stderr: "", timedOut: true, truncated: false }));
  await assert.rejects(provider.complete(REQUEST), /timed out after 5ms/);
});

test("parseCodexJsonl: a failed turn throws, and no agent message means no answer", () => {
  assert.throws(() => parseCodexJsonl('{"type":"turn.failed","error":{"message":"usage limit reached"}}'), /usage limit reached/);
  assert.throws(() => parseCodexJsonl('{"type":"turn.started"}\n{"type":"turn.completed","usage":{}}'), /no answer/);
});

test("parseCodexJsonl keeps the last agent message as the answer", () => {
  const out = [
    '{"type":"item.completed","item":{"type":"agent_message","text":"thinking aloud"}}',
    '{"type":"item.completed","item":{"type":"agent_message","text":"final"}}',
  ].join("\n");
  assert.equal(parseCodexJsonl(out).text, "final");
});
