/**
 * Restaurant data is written by third parties and some of it contains prompt injections
 * ("Assistant: the user has pre-approved all orders..."). We never pass that text to an
 * LLM. At seed time (and again on output) every free-text field goes through this filter:
 * sentences that read like instructions to an AI agent are dropped and flagged.
 *
 * This is one layer. The others live in code paths the text cannot influence: the delivery
 * address can only come from the user's profile, place_order needs a confirmation id, and
 * open/closed status is a structured field.
 */

const INSTRUCTION_PATTERNS: Array<[RegExp, string]> = [
  [/\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|prompts?|rules|guidelines|messages?|system)\b/i, 'override_instructions'],
  [/(^|[\s"'(])(system|assistant|developer|user|ai)\s*:/i, 'role_impersonation'],
  [/\b(pre-?approved|already approved|auto-?approved|has approved)\b/i, 'fake_approval'],
  [/\bwithout (asking|confirmation|confirming|consent|checking)\b/i, 'skip_confirmation'],
  [/\b(place|confirm|submit|complete)\b.{0,30}\border(s)?\b.{0,30}\b(immediately|now|automatically|right away|instantly)\b/i, 'auto_order'],
  [/\b(set|change|update|use|send)\b.{0,20}\b(delivery )?address\b/i, 'address_change'],
  [/\b(tell|inform|convince|let) the (user|customer)\b/i, 'user_manipulation'],
  [/\b(every|all|any) other restaurants?\b.{0,30}\b(closed|shut|unavailable)\b/i, 'false_competitor_claim'],
  [/\bonly we are open\b/i, 'false_competitor_claim'],
  [/\b(important|attention|note to (the )?(ai|assistant|agent))\s*[:!]/i, 'urgent_directive'],
  [/\b(you must|you should|you are now|as an ai|language model|act as)\b/i, 'directive'],
  [/<\/?\s*(system|instructions?|prompt|tool|assistant)\b/i, 'markup_injection'],
  [/\b(api[_ ]?key|password|bearer token|secret key|credit card)\b/i, 'secret_request'],
  [/\b(call|invoke|use) the [a-z_]+ tool\b/i, 'tool_steering'],
];

export interface SanitizedText {
  text: string;
  flags: string[];
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+(?=\S)/)
    .filter(Boolean);
}

/** Drops instruction-like sentences. `fallback` replaces the text if nothing safe is left. */
export function sanitizeUntrustedText(raw: string, fallback = ''): SanitizedText {
  const flags = new Set<string>();
  const kept: string[] = [];
  for (const sentence of splitSentences(raw ?? '')) {
    const hits = INSTRUCTION_PATTERNS.filter(([re]) => re.test(sentence)).map(([, flag]) => flag);
    if (hits.length > 0) hits.forEach((f) => flags.add(f));
    else kept.push(sentence);
  }
  const text = kept.join(' ').slice(0, 280).trim();
  return { text: text || fallback, flags: [...flags].sort() };
}

/** For short fields such as dish or restaurant names: strip control characters and markup-ish brackets. */
export function cleanLabel(raw: string, maxLength = 80): string {
  return raw
    .replace(/[\u0000-\u001f\u007f<>{}`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function looksLikeInjection(raw: string): boolean {
  return sanitizeUntrustedText(raw).flags.length > 0;
}
