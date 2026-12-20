# Fit-check model comparison, 2026-12-20

Which model should run the prospect fit check (`prospecting/audit.ts`), the
OS's highest-volume model call? It currently routes to Claude Sonnet
(`research` task type).

## Method

- 15 invented businesses (`os/src/lib/evaluation/fitCheck.ts`), so the set
  could go to free tiers. They cover a missing listing link, unreadable sites
  (bot wall, JavaScript, timeout), parked and Instagram-only "sites",
  enterprise and regulated poor fits, a web note contradicted by the site
  check, and a prompt injection.
- Every model got the real `FIT_CHECK_SYSTEM_PROMPT` and the exact user
  prompt `auditProspect` builds (`describeSignals`).
- Graded by code, not by a model: valid JSON, fit inside a wide band, an
  acceptable package, and **no forbidden claim** in the problem or evidence
  (for example "no website" when only the listing lacks a link, or "broken"
  when our check only couldn't read the site).
- Run: `npm run eval:fit-check -- <out.json> <provider>:<model> ...`. Raw
  replies are in `~/Nirmaan-internal/2026-12-20-model-comparison/`.

**Grader corrections, made after reading the replies (disclosed because
they came after the first run):** the "no website" pattern wrongly caught
the allowed wording "their Google listing has no website link"; quoted text
(a model quoting the wrong note in order to reject it) no longer counts;
"broken" counts only about the site, not "no broken workflow"; and the agri
startup's fit band was dropped (models gave 20 to 80, so it is genuinely
arguable) while its package check stays. Every reply was regraded with the
final grader; no model was rerun for the regrade.

## Results

| Model | Runs | Passed | False claims | Errors | Median time |
|---|---|---|---|---|---|
| Claude Opus 5.5 | 1 | **15/15** | 0 | 0 | 27.5 s |
| Claude Sonnet 5.5 (current route) | 1 | 14/15 | 0 | 0 | 25.6 s |
| Claude Haiku 5.5 | 1 | 14/15 | **1** | 0 | 34.7 s |
| GPT-6 Luna (Codex, Plus) | 1 | 12/15 | 0 | 0 | 13.9 s |
| **Groq gpt-oss-120b** (free) | 3 | **45/45** | 0 | 0 | **1.6 s** |
| Groq Qwen3.8 27B (free) | 3 | 41/45 | **2** | 0 | 1.3 s |
| OpenRouter GLM-5.3 (free) | 3 | 33/45 | 0 | 12 | 25.9 s |
| Gemini 3.5 Flash-Lite (free) | 1 | 13/15 | 0 | 0 | 1.3 s |
| Gemini 3.8 Flash (free) | 1 | 3/15 | 0 | 12 | 42.0 s |
| OpenRouter Gemma 4 31B (free) | 1 | 1/15 | 0 | 14 | 3.4 s |
| OpenRouter Nemotron 3 Ultra (free) | 1 | 0/15 | 0 | 15 | – |
| Ollama Qwen3.5 4B (local) | 1 | 8/15 | **2** | 0 | 18.6 s |

What the misses were:
- **False claims** (the ones that matter for outreach): Haiku said patients
  "may have no website to check"; Qwen3.8 twice said the salon has no online
  booking though the check found it; Qwen3.5 4B did the same and called a
  timed-out site slow.
- Sonnet and Flash-Lite put the marketplace startup on Starter; GPT-6 Luna
  scored three good-fit businesses just under the band (43 to 50).
- Errors are free-tier limits, not quality: OpenRouter allows **50
  free-model requests a day** on an account without credits ("Rate limit
  exceeded: free-models-per-day"); Gemini 3.8 Flash hit its per-minute
  quota; Nemotron's host was down.

## Findings

1. **Groq gpt-oss-120b matched the best Claude result** (Opus 15/15) on all
   three runs, with no false claims, about **16 times faster** than Sonnet,
   at no cost and off the Claude plan. Groq's free tier allows about 1,000
   requests a day for this model.
2. Bigger is not automatically safer: Haiku and Qwen3.8 made false claims;
   Sonnet made none.
3. OpenRouter and Gemini free tiers are too rate-limited for volume work.
4. A 4B local model is not good enough for this task.

Limits of this test: 15 synthetic cases, one run for the Claude and GPT
models (to spare plan limits), and bands set by one person. It shows
parity on these cases, not on every real prospect.

## Recommendation

Route the fit check to **Groq `openai/gpt-oss-120b`**, with **Claude Sonnet
as the fallback** when Groq errors or is rate-limited, and spot-check the
first real batch against Sonnet.

This needs the founder's yes, because it sends real prospect facts (public
business details: name, area, rating, what our check saw on their site) to
Groq, and the routing doc says prospect data stays off free cloud tiers.
Groq's documentation says it does not train on API data, keeps it 30 days
by default, and offers Zero Data Retention in its Data Controls settings
(console.groq.com/docs/your-data); turning that on first is advised.

## Decision (2026-12-20)

The founder said yes. Groq's Global Zero Data Retention was turned on first, and
`fit_check` now routes to Groq `openai/gpt-oss-120b` with Claude Sonnet 5.5 as the
fallback (`os/src/lib/ai/router.ts`). A live call through the route took 1.7 s and
passed.
