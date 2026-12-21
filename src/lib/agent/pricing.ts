/**
 * List prices in USD per 1M tokens, used only for the eval cost report. Sources (Dec 2026):
 * Google's Gemini API pricing page and costgoat.com/pricing/gemini-api. Gemini 3.8 Flash is
 * at an introductory price until 31 Dec 2026 ($1.50 / $7.50 from 1 Jan 2027).
 * Override with GENIE_PRICE_INPUT_PER_M / GENIE_PRICE_OUTPUT_PER_M for any other model.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  'google:gemini-3.8-flash': { input: 0.75, output: 3.75 },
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
