# Model status check, 2026-12-31

A check of the Claude versions in use and of Ollama. Commands were run on the
founder's Mac on 2026-12-31. No personal data is recorded here.

Some statements in two other documents are now out of date. This record does not
change them:

- [quality-first-model-plan.md](quality-first-model-plan.md) names Opus 5.5 and
  Sonnet 5.5 for Claude Code. The usage below shows 5.6 for both. The plan also
  lists Ollama on this Mac as an available model, including for private data.
  Ollama has been removed.
- [model-routing.md](model-routing.md) says Ollama runs on this machine. It no
  longer does.

## Claude versions in use

Command, from the ip-nirmaan repo: `python3 scripts/model_usage.py`. The script
reads the model name and token counts from Claude Code's local session files
for the last 7 days.

| Model | Used through | Calls (last 7 days) |
|---|---|---|
| claude-opus-5-6 | Claude Code | 751 |
| claude-sonnet-5-6 | Claude Code | 874 |
| claude-haiku-5-5 | Claude Code | 16 |

No call to claude-fable-5-2 appears in this window. Access to Fable 5.2 is not
confirmed.

These are the versions Claude Code ran. On 2026-12-31, before PR #191, the OS
router (`os/src/lib/ai/router.ts`) pinned different IDs: `claude-sonnet-5`,
`claude-opus-5`, `claude-haiku-4-5-20251001`, and the fit-check fallback
`claude-sonnet-5-5`. This record does not cover the router's current pins.

## Ollama

Before removal:

- `ollama list` showed one model, `qwen3.5:4b` (4.0 GB).
- The service ran as the Homebrew launch agent `sh.brew.ollama`.
- The seat usage log had no entries for the `ollama` provider.

Removal, in order: `ollama rm qwen3.5:4b`, `brew services stop ollama`,
`brew uninstall ollama`, then deleting `~/.ollama`.

After removal:

- `command -v ollama` returned nothing.
- No ollama process was running.
- `launchctl list` showed no ollama launch agent.
- `brew list --formula` showed no ollama formula.
- `~/.ollama` was absent.
