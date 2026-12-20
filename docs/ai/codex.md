# Codex in Nirmaan · IMPLEMENTED (2026-12-20)

GPT-6.3 Astra through the Codex CLI, on the owner's ChatGPT Plus (a separate
usage pool from the Claude plan). Two jobs, from the
[quality-first plan](quality-first-model-plan.md):

## 1. Second-vendor review before a PR

```sh
scripts/codex-review.sh          # uncommitted changes
scripts/codex-review.sh main     # this branch against main (or the stacked base)
```

When a Claude session wrote the change, run this in addition to Claude's
`code-review` (low), and fix real findings first. Like that review, it is
advice, not a gate. When Codex wrote the change, Claude's `code-review` is the
second vendor. Effort defaults to `high` (about 1.5 minutes on a small diff);
set `NIRMAAN_CODEX_EFFORT` to change it.

First use (PR #177): it found a mock route that could fall back to a live
model, lost token accounting, a prospect excerpt leaking into the AI ledger
and full URLs going to Groq. Claude's low review had found none of these.

## 2. Standby coding agent when Claude is at its limit

```sh
scripts/codex.sh
```

Same repo, same `AGENTS.md` rules, same checks (`typecheck`, `lint`, `test`,
`next build`) and the same PR process. Codex asks once to trust the folder.
Hand over with a short note: the branch, what is done, what is next. When
Claude's limit resets, Claude picks up from the branch and the note.

## Notes

- Both scripts pin the model and effort per run, so the owner's personal Codex
  defaults stay untouched. Override with `NIRMAAN_CODEX_MODEL`.
- The Plus limits are shared with the owner's own ChatGPT use.
- Claude Code itself cannot run GPT; Codex is a separate tool that reads the
  same `AGENTS.md`.
