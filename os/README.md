# Nirmaan OS (os.nirmaan.online)

Nirmaan's internal operating system and client portal (formerly "Agency OS"). One
Next.js app, three audiences with different permissions:

- **Team** at `/os`: Today, leads and discovery, prospecting and campaigns,
  proposals, projects and traceability, approvals, finance, knowledge and the IP
  library, AI usage, audit log, team.
- **Clients** through private links: `/p/<token>` to review and approve a proposal,
  `/status/<token>` to follow progress.
- **An intake API** at `POST /api/intake` that turns an enquiry into a lead. The
  public website does not use it: its form sends enquiries by email through
  Web3Forms.

**Screens on, worker off since 2026-10-17.** It runs on Fly.io as the app
`nirmaan-os`: the patched build from `main` is deployed (the old v10 build was never
restarted), people sign in with Google and see the data, and the campaign worker is
off (`NIRMAAN_WORKER = "off"`). The email, inbox, Places and Claude credentials were
removed, so nothing reads the inbox, sends email, runs Claude or calls Google Places.
See [deployment](../docs/engineering/deployment.md#worker-off-and-turning-it-back-on)
before turning the worker back on.
This Next.js version has breaking changes: read [AGENTS.md](AGENTS.md) and the guides in
`node_modules/next/dist/docs/` before changing code.

Plans and decisions: [docs/README.md](../docs/README.md). Current roadmap:
[strategy/roadmap.md](../docs/strategy/roadmap.md). How the OS was built, phase by
phase: [history/os-build-log.md](../docs/history/os-build-log.md).

## Where things live

| Path | What it is |
| --- | --- |
| `src/app/` | Routes. `os/` is the team's screens. `p/[token]` and `status/[token]` are client links. `api/` holds the intake, Google sign-in and CI-evidence endpoints. |
| `src/app/os/actions/` | Server actions. Thin: check the capability, then call the domain module. |
| `src/lib/<domain>/` | Business rules, one folder per domain (`auth`, `leads`, `proposals`, `projects`, `trace`, `prospecting`, `finance`, ...). Each function takes an `Actor` and checks a capability first. Tests sit beside the code as `*.test.ts`. |
| `src/lib/ai/` | Everything that calls a model. `router.ts` picks the model per task, `providers/` are the implementations, `costs/` turns usage into dollars, `callModel.ts` is the metered call. |
| `src/lib/agents/` | Agent runtime. Loads `agents/<slug>/agent.md` (at the repo root) and runs it against structured input. |
| `src/lib/orchestrator/` | Dispatches tasks to agents and enforces the quality gates. |
| `src/lib/tools/` | The only tools an agent may use: project-scoped files and the fixed test run. |
| `src/lib/library/` | The reusable IP library (route `/os/library`). |
| `prisma/` | `schema.prisma`, `migrations/`, and `seed.ts` (demo fixtures). Migrations already applied in production are history: never edit or rename one. |
| `scripts/` | `start.sh` (container entry point), `campaign-worker.ts`, `create-user.ts`. |

## Getting started

```bash
npm ci                     # then generate the Prisma client:
npx prisma generate        # (npm may hold back install scripts pending approval)
npx prisma migrate deploy  # creates prisma/dev.db (gitignored)
npm run db:seed            # demo project + demo lead (fixtures)
NIRMAAN_PASSWORD='a long passphrase' npm run user:create -- you@example.com "Your Name" FOUNDER
npm run dev                # http://localhost:3000 → sign in
```

## Checks

All must pass before merging. CI runs the same checks on every pull request that
touches `os/`.

```bash
npm test                   # the full suite, a few seconds
npm run typecheck
npm run lint
npx next build
```

`npm test` runs the test files one at a time (`--test-concurrency=1`): they share
one SQLite database, and a file that waited behind another file's writes for
more than SQLite's 5-second lock timeout failed with "Socket timeout".

## Environment

Local values go in `.env.local`, which git ignores. `.env` holds only the local
database location.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | SQLite file. Local: relative to `prisma/` (set in `.env`). Fly: `file:/data/nirmaan.db`. |
| `PROJECTS_ROOT` | Where project folders are written. Default `../projects` (the repo's `projects/`). Fly: `/data/projects`. |
| `AGENTS_ROOT` | Agent specs. Default `../agents`. |
| `SKILLS_ROOT` | Skill files, loaded only when a caller names them. Default `../skills`. Fly: `/srv/skills`. |
| `CAPABILITY_ROOT` | Where eval runs append capability records (`records/*.jsonl`). Default `../capability`. |
| `CODEX_EXECPATH` | The `codex` CLI for the `codex-cli` provider (GPT on a ChatGPT plan). Default: `codex` on `PATH`. |
| `CLAUDE_CODE_EXECPATH` | The `claude` CLI the OS calls for model work. Default: `claude` on `PATH`. |
| `AGENCY_OS_MODEL_<TASKTYPE>_PROVIDER` / `_ID` | Model routing overrides, e.g. `AGENCY_OS_MODEL_REQUIREMENTS_PROVIDER=mock` to run discovery without a model. Try a model first with `npm run model:try`. |
| `AGENCY_OS_DISABLE_COMPLEXITY_ROUTING` | `1` switches off per-task model up- and down-tiering. |
| `ANTHROPIC_API_KEY` | Only for the raw Anthropic provider, which nothing routes to by default. |
| `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OLLAMA_BASE_URL` | Other models (OpenRouter, Groq, Gemini, OpenAI, local Ollama), used only when a routing override names them. Free models only unless `AGENCY_OS_ALLOW_PAID_MODELS=1`. See [model routing](../docs/ai/model-routing.md). |
| `NIRMAAN_OS_URL` | Public base URL used in links the OS sends. Defaults to the request host. |
| `NIRMAAN_INTAKE_ORIGINS` | Comma-separated origins allowed to post to `/api/intake`. Default `https://nirmaan.online`. |
| `NIRMAAN_PASSWORD` | Password for the account `npm run user:create` makes. |
| `NIRMAAN_PASSWORD_LOGIN` | `off` refuses password sign-in, so only Google sign-in works (set in `fly.toml`). |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | "Sign in with Google". Setup: [deployment](../docs/engineering/deployment.md). |
| `GOOGLE_PLACES_API_KEY` | Prospecting: Google Places search. Optional; without it, searches use the web only. |
| `OUTREACH_FROM`, `SMTP_URL` or `RESEND_API_KEY`, `IMAP_URL` | Prospecting: send approved outreach from our mailbox and read replies. Also `OUTREACH_SENDER_NAME`, `OUTREACH_WHATSAPP_NUMBER`, `OUTREACH_DAILY_LIMIT` (default 400) and more. See [prospecting](../docs/product/prospecting.md). |

## Campaign worker

`npm run campaigns:worker` runs a tick every minute. `npm run campaigns:tick` runs
one tick, for cron. On Fly the worker runs beside the web app (`scripts/start.sh`).
Never run a local worker while the server's is running: two workers on two databases
would contact the same businesses twice.
