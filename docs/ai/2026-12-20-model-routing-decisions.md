# Non-Claude model routing decisions, 2026-12-20

PR #175 lets the OS send a task type to Ollama, OpenRouter, Groq, Google
Gemini or OpenAI. That opens a data boundary: prompts can leave the OS for
four third parties. This record states what was chosen and why. It is an
agent record of the change as written, not the founder's approval and not a
sign-off. Any paid use still needs the founder.

## Decision

1. One provider (`openaiCompatible.ts`) speaks OpenAI's chat-completions
   format for all five endpoints, using plain `fetch`.
2. Every task type still routes to Claude by default. A type moves only
   through `AGENCY_OS_MODEL_<TYPE>_PROVIDER` / `_ID` in `os/.env.local`.
3. Free only, enforced in code: OpenRouter needs a `:free` model id and
   `openai` is refused, until `AGENCY_OS_ALLOW_PAID_MODELS=1`, which needs the
   founder's approval of the spend.
4. No client, prospect or personal data goes to a cloud provider. INR and
   client work stay on Claude. Ollama (on this machine, removed 2026-12-31, see [model-routing.md](model-routing.md)) was the only choice
   for private text.
5. Web research refuses these providers; unknown provider names throw.

## Alternatives considered

- **Claude only (status quo).** Simplest and the best privacy terms, but every
  task pays Claude rates, even cheap triage.
- **A vendor SDK per provider.** More code and new dependencies (manifests are
  protected); the shared wire format makes one `fetch` provider enough.
- **Ollama only.** Private and free, but an 8 GB Mac runs only about 4B models.
- **Paid models allowed by default.** Rejected: spend needs founder approval.

## Privacy and cost consequences

- Free cloud tiers (Gemini's for certain) may train on prompts. The rule in
  point 4 is a convention plus the opt-in override; code does not inspect
  prompts for client data. The reviewer of any override must check the task
  type carries no such data.
- Cost: free tiers have rate limits and can change terms or start billing.
  Groq and Gemini stay free only while their accounts have no billing set up.
- Secrets: API keys live only in `os/.env.local`; `redactSecrets` catches
  these providers' key shapes.

## Revisit when

- A task type is actually moved off Claude (try it first with
  `npm run model:try`), or a provider changes its free-tier or training terms.
- Any client or prospect text is proposed for a non-Ollama provider.
- The founder approves paid models.
