/**
 * Try one model by hand before routing any task type to it:
 *
 *   npm run model:try -- <provider> <model> "<prompt>"
 *   npm run model:try -- ollama qwen3.5:4b "Classify this lead: ..."
 *   npm run model:try -- openrouter nvidia/nemotron-3-ultra-550b-a55b:free "Draft a two-line intro for a dentist"
 *
 * Prints the answer, time taken and token usage. Calls the provider
 * directly, so nothing is written to the OS database. Keys come from
 * os/.env.local. Free models only unless AGENCY_OS_ALLOW_PAID_MODELS=1.
 */
import { providerFor } from "@/lib/ai/providerFor";
import { MODEL_PROVIDER_NAMES, type ModelProviderName } from "@/lib/ai/router";

async function main() {
  const [provider, model, ...rest] = process.argv.slice(2);
  const prompt = rest.join(" ");
  if (!provider || !model || !prompt) {
    console.error('Usage: npm run model:try -- <provider> <model> "<prompt>"');
    console.error(`Providers: ${MODEL_PROVIDER_NAMES.join(", ")}`);
    process.exit(2);
  }
  if (!(MODEL_PROVIDER_NAMES as readonly string[]).includes(provider)) {
    console.error(`Unknown provider "${provider}". Use one of: ${MODEL_PROVIDER_NAMES.join(", ")}`);
    process.exit(2);
  }
  const started = Date.now();
  const result = await providerFor({ provider: provider as ModelProviderName, model, maxTokens: 2048 }).complete({
    systemPrompt: "You are a helpful assistant.",
    userPrompt: prompt,
    model,
    maxTokens: 2048,
  });
  console.log(result.text);
  console.log(
    `\n— ${result.provider} ${result.model}, ${((Date.now() - started) / 1000).toFixed(1)} s` +
      (result.usage ? `, ${result.usage.inputTokens} in / ${result.usage.outputTokens} out tokens` : "") +
      (typeof result.costUsd === "number" ? `, $${result.costUsd}` : "")
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
