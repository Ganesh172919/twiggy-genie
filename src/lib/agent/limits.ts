import type { ModelMessage } from 'ai';

const NOT_MONEY = String.raw`(?!\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours|km|kms|people|persons|plates|pcs|pieces)\b)`;

const LIMIT_PATTERNS: RegExp[] = [
  // "under 300", "below ₹350", "less than rs 200", "within 500", "budget of 400", "max 250"
  new RegExp(
    String.raw`\b(?:under|below|less than|within|up ?to|upto|max(?:imum)?|not more than|no more than|budget(?: of| is)?|at most)\s*(?:rs\.?|inr|₹)?\s*(\d{1,6})\b${NOT_MONEY}`,
    'gi',
  ),
  // Hinglish: "300 ke andar", "300 tak", "300 se kam"
  new RegExp(String.raw`(?:rs\.?|inr|₹)?\s*(\d{1,6})\s*(?:rs|rupees|inr)?\s*(?:ke andar|ke under|tak|se kam)\b`, 'gi'),
];

/** A price limit stated in one message ("under 300" -> 300), or null. */
export function extractPriceLimit(text: string): number | null {
  const values = LIMIT_PATTERNS.flatMap((pattern) =>
    [...text.replace(/,(\d{3})/g, '$1').matchAll(pattern)].map((match) => Number(match[1])),
  ).filter((value) => value >= 0 && value <= 100_000);
  return values.length ? Math.min(...values) : null;
}

/** The most recent price limit the user stated in this conversation. */
export function statedPriceLimit(messages: ModelMessage[]): number | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    const text = typeof m.content === 'string' ? m.content : m.content.map((p) => (p.type === 'text' ? p.text : '')).join(' ');
    const limit = extractPriceLimit(text);
    if (limit !== null) return limit;
  }
  return null;
}
