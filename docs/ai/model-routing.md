# Model routing · IMPLEMENTED (per task type + complexity nudge) / PLANNED (criticality)

`src/lib/ai/router.ts` maps task types to models:

| Task type | Used for | Default tier |
|---|---|---|
| classification | cheap triage | Haiku |
| requirements, content, research, code | most agent work, including discovery | Sonnet |
| architecture | architecture, security, orchestration decisions | Opus |
| fit_check | prospect fit check (`prospecting/audit.ts`) | Groq `openai/gpt-oss-120b`, fallback Sonnet |

Plus `complexityHeuristic.ts` nudges one tier up or down per task from its
text (free, no extra model call), logged when it fires.

**IMPLEMENTED (Phase 2), criticality routing:** `CRITICAL_AGENTS` (orchestrator,
principal-architect, security-engineer, devops-engineer, sre) are never
down-tiered by the complexity heuristic, and every run creates a mandatory
human review task. **PLANNED:** pinning low-risk bulk work to the cheapest tier.
Overrides per task type via `AGENCY_OS_MODEL_<TYPE>_PROVIDER/_ID` env vars.

**Fallbacks · IMPLEMENTED (2026-12-20).** A task type can list tested fallback
models (`DEFAULT_FALLBACKS` in `router.ts`). `callModel` tries them in order when the
primary errors, or when its reply fails the caller's `validate` check (the fit check
passes `parseAudit`). Every attempt writes its own `AiUsage` row. Override with
`AGENCY_OS_MODEL_<TYPE>_FALLBACK=provider:model,...` or `none`. List only models that
passed the task's eval.

## Other models: OpenAI, Gemini and open models · IMPLEMENTED (free only)

`src/lib/ai/providers/openaiCompatible.ts` is one provider for every service that
speaks OpenAI's chat-completions format. Pick it per task type with the usual
override, `AGENCY_OS_MODEL_<TYPE>_PROVIDER` and `_ID`.

| Provider | What it gives | Key in `os/.env.local` | Cost |
|---|---|---|---|
| `codex-cli` | GPT models (e.g. `gpt-6.3-astra`, `gpt-6-luna`) through the `codex` CLI signed in with ChatGPT | none (`codex login`; `CODEX_EXECPATH` to move it) | the ChatGPT plan, shared with personal use |
| `ollama` | Open models on this machine (8 GB Mac: about 4B, e.g. `qwen3.5:4b`). Not installed on the founder's Mac since 2026-12-31. | none (`OLLAMA_BASE_URL` to move it) | free, private |
| `openrouter` | Hundreds of closed and open models; the free ones end in `:free` | `OPENROUTER_API_KEY` | free models only |
| `groq` | Fast open models, e.g. `openai/gpt-oss-120b` (about 1,000 requests a day) | `GROQ_API_KEY` | free tier |
| `gemini` | Google's Gemini Flash and Gemma models | `GEMINI_API_KEY` | free tier |
| `openai` | OpenAI's GPT models | `OPENAI_API_KEY` | always paid |

**Accounts (set up 2026-12-20).** Gemini, OpenRouter and Groq keys belong to the
nirmaansoftware@ Google login; `codex-cli` uses the owner's personal ChatGPT Plus. The
OpenRouter key has a **$0 credit limit**, so it can call only free models even if the
code guard were bypassed; free calls still pass (checked live). First live results:
Groq `openai/gpt-oss-120b` 0.5 s, OpenRouter `z-ai/glm-5.3:free` 2 s, Gemini
`gemini-3.5-flash-lite` 3 s, all correct on a lead-classification test. Free tiers
return 429 (per-minute limits) and 503 (busy) often; callers must expect both.

**Free only, by code.** OpenRouter refuses any model without `:free`, and `openai` is
refused, until `AGENCY_OS_ALLOW_PAID_MODELS=1` is set. Set it only after the founder
approves the spend. Groq and Gemini stay free while their accounts have no billing set
up; keep it off.

**Privacy.** Free cloud tiers (Gemini's for certain) may use prompts to improve their
models. Route only work with no client, prospect or personal data to them. INR and
client work stay on Claude. Ollama is no longer installed on the founder's Mac (removed
2026-12-31). The routing decision of 2026-12-20 keeps client and INR work on Claude, and private text now has no other approved provider.

**One exception, the founder's yes (2026-12-20): the prospect fit check goes to
Groq.** It sends public business facts (name, area, rating, what our site check saw)
to Groq `openai/gpt-oss-120b`, which scored 45/45 with no false claims
([comparison](2026-12-20-fit-check-comparison.md)). The Groq account has **Global
Zero Data Retention on** (console → Settings → Data Controls), so inputs and outputs
are not stored; Groq's docs also say API data is not used for training. Any other
prospect or client task needs its own yes.

Decision record: [2026-12-20-model-routing-decisions.md](2026-12-20-model-routing-decisions.md).

**codex-cli runs with no tools.** Codex is an agent; the provider switches off its
shell, code mode, apps, plugins, browser, image and hook features, runs each call in a
fresh empty folder with a read-only sandbox and no saved session, and ignores the
user's own Codex config. Checked on codex-cli 0.179.0: asked to run `ls ~`, it fails
closed and answers in text. The ChatGPT plan's usage limits are shared with the
owner's own ChatGPT and Codex use; keep it for work worth it. The plan's model list:
`codex debug models`.

**No web search.** These providers have no web tools here, so prospecting's web
research refuses them; keep `research` on Claude.

**Defaults stay on Claude** except `fit_check` (above). Move another task type only
after trying the model on real work of that type. The first example needs Ollama installed, which the founder's Mac no longer has. The second needs only the OpenRouter key:

```sh
cd os
npm run model:try -- ollama qwen3.5:4b "Classify this lead as web, app or other: ..."
npm run model:try -- openrouter nvidia/nemotron-3-ultra-550b-a55b:free "Draft a two-line intro for a dentist"
```

Then, for example, in `os/.env.local`:

```sh
# Only if Ollama is installed; otherwise leave these two lines out.
AGENCY_OS_MODEL_CLASSIFICATION_PROVIDER=ollama
AGENCY_OS_MODEL_CLASSIFICATION_ID=qwen3.5:4b
```

Ollama setup, only if it is reinstalled: `brew install ollama`, `brew services start ollama`, then `ollama pull qwen3.5:4b`.

**Thinking.** Ollama gets `reasoning_effort: none` by default: Qwen3.5 4B answered a
one-word classification in 2 tokens (2 s) without thinking and 466 with it. Set
`OLLAMA_REASONING_EFFORT` (`low`, `medium`, `high`, or `model` to leave it to the model)
for harder work. Other endpoints send nothing unless `<ENDPOINT>_REASONING_EFFORT` is
set, e.g. `GROQ_REASONING_EFFORT=high`. An empty reply cut off by the token limit
says so in the error.
Free model lists change weekly; check https://openrouter.ai/collections/free-models.
