/**
 * Paid list prices in USD per 1M tokens, used only for the eval cost estimate.
 * Gemini 3.5 Flash Lite: https://aistudio.google.com/docs/models/gemini-3.5-flash-lite
 * Set both GENIE_PRICE_* overrides to 0 for a confirmed free-tier run.
 * These estimates are not a provider billing statement.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  // Paid-list-price equivalent; Gemini also offers a quota-limited free tier.
  'google:gemini-3.5-flash-lite': { input: 0.30, output: 2.50 },
  'google:gemini-2.5-flash-lite': { input: 0.1, output: 0.4 },
};

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export function pricePerMillion(spec: string): { input: number; output: number } | null {
  const input = Number(process.env.GENIE_PRICE_INPUT_PER_M);
  const output = Number(process.env.GENIE_PRICE_OUTPUT_PER_M);
  if (Number.isFinite(input) && Number.isFinite(output) && process.env.GENIE_PRICE_INPUT_PER_M) return { input, output };
  return PRICES[spec] ?? null;
}

/** Cost in USD, or null when we do not know the model's price. */
export function estimateCostUsd(spec: string, usage: TokenUsage): number | null {
  const price = pricePerMillion(spec);
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1_000_000;
}
