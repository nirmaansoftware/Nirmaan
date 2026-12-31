# Quality-first model plan · IMPLEMENTED, steps 1 to 5 (2026-12-20)

> Updated 2026-12-31: the Claude versions below are the ones Claude Code ran in
> the last week (Opus 5.6, Sonnet 5.6), and Ollama is no longer installed on the
> founder's Mac. Evidence: [2026-12-31-model-status-check.md](2026-12-31-model-status-check.md).
> The OS router (`os/src/lib/ai/router.ts`) pins the same versions (claude-opus-5-6,
> claude-sonnet-5-6, claude-haiku-5-5), except the fit-check fallback, which stays
> claude-sonnet-5-5 until Sonnet 5.6 passes the fit-check eval. The fit-check results
> keep the versions they were run on.

Goal: the best code and answers Nirmaan can get, while running out of plan
limits rarely. Quality is the constraint, budget is the thing we optimise.
So the rule is never "use a weaker model to save money". It is: **spend the
best model's limits only where its quality shows, and get everything else
from pools we already pay for or that are free, after a test proves parity.**

## What we have (all paid for already, or free)

| Pool | Models | Limit shape | Best at |
|---|---|---|---|
| Claude plan (`claude-code-cli`, Claude Code) | Fable 5.2 (access not confirmed), Opus 5.6, Sonnet 5.6, Haiku 5.5 (the OS router pins the same versions, see the note at the top) | 5-hour and weekly limits | orchestration, hard code, architecture, careful writing |
| ChatGPT Plus (`codex-cli`, Codex CLI) | GPT-6.3 Astra, 6.2 Sol, 6.1 Terra, 6 Luna | its own limits, shared with personal ChatGPT | a second top coder and an independent reviewer |
| Groq (free) | gpt-oss-120b/20b, Qwen3.8 27B | ~1,000 requests/day per model | fast, cheap, structured jobs |
| OpenRouter (free, key capped at $0) | GLM-5.3, Nemotron 3 Ultra, Gemma 4, 11 more | **50 free requests a day** in total, models come and go | occasional second opinions, not volume |
| Gemini (free) | Gemini 3.x Flash, Gemma 4 | tight per-minute limits | bulk, non-private text |

Two subscriptions mean **two separate limit pools of top-tier models**.
That is the biggest lever: Claude and GPT-6.3 Astra are level on the
benchmarks (December 2026), so moving work between them costs no quality.

## Principles

1. **Quality gates decide routing, not price.** A task moves to a cheaper
   model only after the same test set shows it scores as well as the current
   model on that task (the fit-check comparison is the first such test). A
   regression moves it back.
2. **Verification beats a bigger model.** Tests, types, lint and builds catch
   more than an upgrade does, and cost no model calls. Keep them first.
3. **Two vendors review better than one.** A second model from a different
   vendor finds different mistakes. Use GPT as the second pair of eyes on
   Claude's work, and the reverse. Real client, prospect, personal and INR data
   stays out of GPT (principle 4); code and fixtures without it still get the
   second check that AGENTS.md requires.
4. **Private data never goes to free cloud tiers** (they may train on it).
   Client, prospect and INR work stay on Claude (Ollama, the only other private option, was removed from this Mac on 2026-12-31). One
   exception, by the founder's yes of 2026-12-20: the prospect fit check
   (public business facts only) runs on Groq, with Zero Data Retention on
   ([model-routing.md](model-routing.md)). Anything else needs its own yes.
5. **Measure.** `AiUsage` records every OS call; the plan's own `/usage`
   shows Claude Code usage. Decide from those, not guesses.

## Routing by kind of work

| Work | Primary | Second opinion / fallback | Why |
|---|---|---|---|
| Orchestration, planning, architecture | Claude Opus 5.6 (Fable 5.2 if access is confirmed) | GPT-6.3 Astra (Codex) reviews the plan; no real client, prospect, personal or INR data sent | top of agentic benchmarks; mistakes here are the most expensive |
| Writing and changing code | Claude Sonnet 5.6, Opus for hard parts | GPT-6.3 Astra when Claude is at its limit; no real client, prospect, personal or INR data sent | quality held by tests, not by always using the largest model |
| Code review (author pre-check) | GPT-6.3 Astra via Codex; no real client, prospect, personal or INR data in the diff | Claude | independent vendor, and it spends the Plus pool, not Claude's |
| Exploration, search, summaries inside Claude Code | Sonnet or Haiku subagents | | reading files needs no top model |
| Client-facing writing (outreach, proposals) | Claude Sonnet 5.6 | | tone and the no-false-claims rules matter |
| Prospect fit check (public business facts only) | Groq gpt-oss-120b (founder's yes 2026-12-20, ZDR on) | Claude Sonnet | 45/45 on the [fit-check comparison](2026-12-20-fit-check-comparison.md), no false claims, 16× faster than Sonnet |
| Lead triage (enquiries, contact details) | Claude Haiku or Sonnet | | private data: not covered by the Groq decision, untested |
| Bulk first drafts of non-private text | best free model that passes its test | Claude edits the final | volume work off the plan |
| Anything with client, prospect or personal data | Claude only, except the prospect fit check above | | privacy rule |

## Claude Code habits that save limits without losing quality

All are official features (docs: code.claude.com/docs/en/costs, model-config, sub-agents):

- **`opusplan`**: Opus while planning, Sonnet while carrying out the plan.
- **Subagents with `model: sonnet` or `haiku`** for searching and reading;
  the main session keeps the top model for decisions.
- **`/effort`**: lower effort for routine edits, high for design and debugging.
- **`/clear` between unrelated tasks, `/compact <focus>` in long ones.** A
  long context is re-read on every turn; this session is an example.
- **Skills instead of a big CLAUDE.md**: skills load only when used.
- **graphify first** (already a rule): a scoped graph answer instead of
  reading many files.
- **Not a saver:** fast mode draws extra usage credits; it does not stretch
  plan limits.

## When Claude's limit is hit

1. Keep working in **Codex CLI on GPT-6.3 Astra** for coding, with no real client, prospect, personal or INR data (same repo,
   same tests, same PR rules). Quality is level; only the limit pool changes.
2. The OS falls back per task type to the next model that passed its test,
   never to an untested one.
3. The auto-resume tooling (suspended 2026-11-25) can restart Claude work
   at the reset.

## Steps

| # | Step | Owner | Needs founder? |
|---|---|---|---|
| 1 | **Done.** Fit-check comparison ([results](2026-12-20-fit-check-comparison.md)); fit check routed to Groq with Sonnet fallback, Groq ZDR on | agent | founder said yes 2026-12-20 |
| 2 | **Done.** Per-task fallback chain (`DEFAULT_FALLBACKS`, `callModel` tries them in order; [model-routing.md](model-routing.md)) | agent | no |
| 3 | **Done.** `scripts/codex-review.sh`, rule in AGENTS.md ([codex.md](codex.md)) | agent | no |
| 4 | **Done, changed.** Subagents without their own model run on Sonnet (`CLAUDE_CODE_SUBAGENT_MODEL`); `opusplan` is **not** the default (see below) | agent | no |
| 5 | **Done.** `scripts/codex.sh` ([codex.md](codex.md)) | agent | no |
| 6 | Change a PR review key to GPT | founder | yes: review gates are the founder's |
| 7 | Any paid API or plan upgrade | founder | yes, and out of scope (fixed budget) |

**Why `opusplan` is not the default.** It runs Sonnet for every turn outside
plan mode, so most coding would move from Opus to Sonnet. Principle 1 says
work moves to a cheaper model only after a test shows parity, and no coding
test has. So the main session keeps its model; `/model opusplan` is the first
thing to switch to when the weekly limit runs low, before Codex takes over.

**Where the settings live.** `~/Nirmaan/.claude/settings.json` (outside the
repos), read by sessions started in `~/Nirmaan`.

## Is Claude the right orchestrator?

Yes, today. Fable 5.2 (access not confirmed for this account) leads SWE-bench Pro (93%) and the Artificial Analysis
index, narrowly ahead of GPT-6.3 Astra. Claude Code cannot run on another
vendor's model: Anthropic's gateway docs say it does not support routing
Claude Code to non-Claude models, and subagents take Claude models only
(code.claude.com/docs/en/llm-gateway, /sub-agents). If GPT ever clearly
leads, the switch is to a different harness (Codex CLI, which reads the
same AGENTS.md), not a setting in Claude Code. Inside Nirmaan OS the
orchestrator's model is a router entry, so it could move with one env
override, after its eval.
