import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand, type RunCommandResult } from "@/lib/process/commandRunner";
import type { CompletionRequest, CompletionResult, ModelProvider, TokenUsage } from "@/lib/ai/providers/types";

/**
 * GPT models through OpenAI's `codex` CLI, signed in with a ChatGPT plan:
 * billed against that plan, not the metered OpenAI API. The GPT
 * counterpart of claudeCodeCli.ts, with the same contract: a system prompt
 * and a user prompt in, text out, no tools.
 *
 * Codex is an agent, so every tool is switched off (shell, code mode, apps,
 * plugins, browser, images, hooks) and verified on codex-cli 0.179.0: asked
 * to run `ls ~`, the call fails closed inside Codex and answers in text.
 * Each call also runs in a fresh empty folder with a read-only sandbox,
 * keeps no session on disk, and ignores the user's own Codex config (so a
 * personal default such as "ultra" reasoning never applies here).
 *
 * `codex exec` has no system-prompt flag, so both prompts go in one stdin
 * message under headings. The plan's usage limits are shared with the
 * person's own ChatGPT and Codex use.
 */

export const CODEX_DISABLED_FEATURES = [
  "shell_tool",
  "unified_exec",
  "code_mode_host",
  "apps",
  "plugins",
  "browser_use",
  "in_app_browser",
  "image_generation",
  "view_image",
  "hooks",
] as const;

interface CodexEvent {
  type?: string;
  item?: { type?: string; text?: string; phase?: string; message?: string; severity?: string };
  usage?: { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
  message?: string;
}

function count(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : undefined;
}

/** Codex's input_tokens includes cached tokens; TokenUsage.inputTokens is uncached only. */
export function codexUsage(usage: CodexEvent["usage"]): TokenUsage | undefined {
  const input = count(usage?.input_tokens);
  const output = count(usage?.output_tokens);
  if (input === undefined || output === undefined) return undefined;
  const cached = count(usage?.cached_input_tokens);
  if (cached !== undefined && cached <= input) return { inputTokens: input - cached, outputTokens: output, cacheReadInputTokens: cached };
  return { inputTokens: input, outputTokens: output };
}

/** Reads `codex exec --json` output: the last agent message is the answer; a failed turn is an error. */
export function parseCodexJsonl(stdout: string): { text: string; usage?: TokenUsage } {
  let text = "";
  let usage: TokenUsage | undefined;
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    let event: CodexEvent;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === "item.completed" && event.item?.type === "agent_message" && typeof event.item.text === "string") {
      text = event.item.text;
    } else if (event.type === "turn.completed") {
      usage = codexUsage(event.usage);
    } else if (event.type === "turn.failed" || (event.type === "error" && !event.item)) {
      throw new Error(`codex CLI reported an error: ${event.error?.message ?? event.message ?? line.slice(0, 300)}`);
    }
  }
  if (!text.trim()) throw new Error(`codex CLI returned no answer: ${stdout.slice(-500)}`);
  return { text, usage };
}

export function codexPrompt(req: CompletionRequest): string {
  return [
    "Answer in text only. You have no tools; do not try to run commands or read files.",
    "",
    "# Instructions",
    "",
    req.systemPrompt,
    "",
    "# Task",
    "",
    req.userPrompt,
  ].join("\n");
}

type Runner = (cmd: string, args: string[], opts: { cwd: string; timeoutMs: number; input?: string }) => Promise<RunCommandResult>;

export class CodexCliProvider implements ModelProvider {
  constructor(
    private execPath: string = process.env.CODEX_EXECPATH ?? "codex",
    private timeoutMs: number = 300_000,
    /** Injected in tests to avoid actually shelling out. */
    private runner: Runner = runCommand
  ) {}

  async complete(req: CompletionRequest): Promise<CompletionResult> {
    const workdir = await mkdtemp(join(tmpdir(), "nirmaan-codex-"));
    try {
      const args = [
        "exec",
        "--json",
        "--ephemeral",
        "--skip-git-repo-check",
        "--ignore-user-config",
        "--ignore-rules",
        "--sandbox",
        "read-only",
        "--model",
        req.model,
        ...CODEX_DISABLED_FEATURES.flatMap((feature) => ["--disable", feature]),
        "--cd",
        workdir,
        "-",
      ];
      const result = await this.runner(this.execPath, args, { cwd: workdir, timeoutMs: this.timeoutMs, input: codexPrompt(req) });

      if (result.timedOut) throw new Error(`codex CLI call timed out after ${this.timeoutMs}ms.`);
      if (result.exitCode !== 0) {
        throw new Error(
          `codex CLI exited with code ${result.exitCode}. Is it installed and signed in (codex login)? stderr: ${result.stderr.slice(-500) || "(empty)"}`
        );
      }
      const { text, usage } = parseCodexJsonl(result.stdout);
      return { text, provider: "codex-cli", model: req.model, usage };
    } finally {
      await rm(workdir, { recursive: true, force: true });
    }
  }
}
