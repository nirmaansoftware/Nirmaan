#!/bin/sh
# Second-vendor author pre-check (docs/ai/codex.md): GPT-6.3 Astra, on the
# owner's ChatGPT Plus, reviews this branch's changes. Runs in addition to
# Claude's code-review (low); like it, it is advice, not a gate.
#
#   scripts/codex-review.sh            # changes not yet committed
#   scripts/codex-review.sh <base>     # this branch against <base>, e.g. main
set -eu
cd "$(git rev-parse --show-toplevel)"
MODEL="${NIRMAAN_CODEX_MODEL:-gpt-6.3-astra}"
EFFORT="${NIRMAAN_CODEX_EFFORT:-high}"
# Codex's own review prompt is used (a custom prompt can't be combined with
# --base/--uncommitted); Codex reads AGENTS.md for the repo's rules itself.
if [ $# -ge 1 ]; then
  exec codex review -c model="\"$MODEL\"" -c model_reasoning_effort="\"$EFFORT\"" --base "$1"
else
  exec codex review -c model="\"$MODEL\"" -c model_reasoning_effort="\"$EFFORT\"" --uncommitted
fi
