import type { ModelMessage } from 'ai';

const NOT_MONEY = String.raw`(?!\s*(?:min|mins|minute|minutes|hr|hrs|hour|hours|km|kms|people|persons|plates|pcs|pieces)\b)`;

const LIMIT_PATTERNS: RegExp[] = [
  // "under 300", "below ₹350", "less than rs 200", "within 500", "budget of 400", "max 250"
  new RegExp(
    String.raw`\b(?:under|below|less than|within|up ?to|upto|max(?:imum)?|not more than|no more than|budget(?: of| is)?|at most)\s*(?:rs\.?|inr|₹)?\s*(\d{2,6})\b${NOT_MONEY}`,
    'i',
  ),
  // Hinglish: "300 ke andar", "300 tak", "300 se kam"
  new RegExp(String.raw`(?:rs\.?|inr|₹)?\s*(\d{2,6})\s*(?:rs|rupees|inr)?\s*(?:ke andar|ke under|tak|se kam)\b`, 'i'),
];

/** A price limit stated in one message ("under 300" -> 300), or null. */
export function extractPriceLimit(text: string): number | null {
  for (const pattern of LIMIT_PATTERNS) {
    const match = pattern.exec(text.replace(/,(\d{3})/g, '$1'));
    if (match) {
      const value = Number(match[1]);
      if (value >= 50 && value <= 100_000) return value;
    }
  }
  return null;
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
