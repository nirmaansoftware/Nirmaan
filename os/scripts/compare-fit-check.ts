/**
 * Compares models on the prospect fit check (src/lib/evaluation/fitCheck.ts):
 *
 *   npm run eval:fit-check -- <out.json> <provider>:<model> [<provider>:<model> ...]
 *   npm run eval:fit-check -- /tmp/fit.json groq:openai/gpt-oss-120b claude-code-cli:claude-sonnet-5-5
 *
 * Runs every case against every model (models in parallel, cases one at a
 * time per model), retries rate-limit and busy errors, grades by code, writes
 * all replies and grades to <out.json> and prints a summary. Each result is
 * also appended to <out.json>.jsonl as it lands, and a rerun skips the
 * model/case pairs already graded there, so an interrupted run resumes. Calls providers
 * directly: nothing is written to the OS database. Free models only unless
 * AGENCY_OS_ALLOW_PAID_MODELS=1. The cases are invented businesses.
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { providerFor } from "@/lib/ai/providerFor";
import { MODEL_PROVIDER_NAMES, type ModelProviderName } from "@/lib/ai/router";
import { FIT_CHECK_SYSTEM_PROMPT } from "@/lib/prospecting/audit";
import { FIT_CHECK_CASES, fitCheckPrompt, gradeFitCheck, type FitCheckGrade } from "@/lib/evaluation/fitCheck";

interface Row {
  model: string;
  caseId: string;
  ms: number;
  attempts: number;
  reply?: string;
  error?: string;
  grade?: FitCheckGrade;
  outputTokens?: number;
}

const RETRYABLE = /HTTP (429|500|502|503|504)|rate limit|timed out|returned no text|could not be reached|overloaded|DEGRADED/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let progressFile = "";
const done = new Map<string, Row>();

async function runModel(spec: string): Promise<Row[]> {
  const i = spec.indexOf(":");
  const provider = spec.slice(0, i) as ModelProviderName;
  const model = spec.slice(i + 1);
  if (!MODEL_PROVIDER_NAMES.includes(provider)) throw new Error(`Unknown provider in "${spec}"`);
  const p = providerFor({ provider, model, maxTokens: 4096 });
  const rows: Row[] = [];
  for (const c of FIT_CHECK_CASES) {
    const previous = done.get(`${spec}\u0000${c.id}`);
    if (previous) {
      rows.push(previous);
      continue;
    }
    const row: Row = { model: spec, caseId: c.id, ms: 0, attempts: 0 };
    for (let attempt = 1; attempt <= 4; attempt++) {
      row.attempts = attempt;
      const started = Date.now();
      try {
        const out = await p.complete({ systemPrompt: FIT_CHECK_SYSTEM_PROMPT, userPrompt: fitCheckPrompt(c), model, maxTokens: 4096 });
        row.ms = Date.now() - started;
        row.reply = out.text;
        row.outputTokens = out.usage?.outputTokens;
        row.grade = gradeFitCheck(c, out.text);
        row.error = undefined;
        break;
      } catch (err) {
        row.ms = Date.now() - started;
        row.error = err instanceof Error ? err.message.slice(0, 300) : String(err);
        if (!RETRYABLE.test(row.error) || attempt === 4) break;
        await sleep(15_000 * attempt);
      }
    }
    rows.push(row);
    if (row.grade) appendFileSync(progressFile, JSON.stringify(row) + "\n");
    process.stderr.write(`${spec} ${c.id}: ${row.grade ? (row.grade.passed ? "pass" : `FAIL ${row.grade.reason}`) : `ERROR ${row.error}`}\n`);
  }
  return rows;
}

async function main() {
  const [out, ...specs] = process.argv.slice(2);
  if (!out || specs.length === 0) {
    console.error("Usage: npm run eval:fit-check -- <out.json> <provider>:<model> [...]");
    process.exit(2);
  }
  progressFile = `${out}.jsonl`;
  if (existsSync(progressFile)) {
    for (const line of readFileSync(progressFile, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const row = JSON.parse(line) as Row;
      done.set(`${row.model}\u0000${row.caseId}`, row);
    }
  }
  const all = (await Promise.all(specs.map((s) => runModel(s).catch((e) => [{ model: s, caseId: "*", ms: 0, attempts: 0, error: String(e) } as Row])))).flat();
  writeFileSync(out, JSON.stringify({ ranAt: new Date().toISOString(), cases: FIT_CHECK_CASES.length, rows: all }, null, 2));

  console.log("\nmodel | passed | false claims | bad JSON | errors | median s");
  for (const spec of specs) {
    const r = all.filter((x) => x.model === spec);
    const graded = r.filter((x) => x.grade);
    const times = graded.map((x) => x.ms).sort((a, b) => a - b);
    const median = times.length ? times[Math.floor(times.length / 2)] / 1000 : NaN;
    console.log(
      [
        spec,
        `${graded.filter((x) => x.grade!.passed).length}/${FIT_CHECK_CASES.length}`,
        graded.reduce((n, x) => n + x.grade!.falseClaims.length, 0),
        graded.filter((x) => !x.grade!.parsed).length,
        r.filter((x) => !x.grade).length,
        median.toFixed(1),
      ].join(" | ")
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
