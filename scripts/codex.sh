#!/bin/sh
# Standby coding agent when Claude is at its limit (docs/ai/codex.md):
# Codex CLI on GPT-6.3 Astra, the owner's ChatGPT Plus, in this repo. Codex
# reads AGENTS.md, so the same rules, checks and PR process apply.
#
#   scripts/codex.sh                 # interactive
#   scripts/codex.sh "fix the failing test in os/"   # start with a task
set -eu
cd "$(git rev-parse --show-toplevel)"
exec codex -c model="\"${NIRMAAN_CODEX_MODEL:-gpt-6.3-astra}\"" -c model_reasoning_effort="\"${NIRMAAN_CODEX_EFFORT:-high}\"" "$@"
