/**
 * Deterministic consent detection for Genie. The LLM decides when to *ask*; code decides
 * whether the user's latest message actually *said yes*. English, Hindi and Hinglish.
 */

const AFFIRMATIVE =
  /\b(yes|yeah|yea|yep|yup|ya|yah|yess+|sure|ok|okay|okey|okk+|k|kk|confirm|confirmed|go ahead|go for it|place it|place the order|place my order|place order|order it|book it|do it|proceed|sounds good|looks good|perfect|absolutely|definitely|of course|please do|haan|haa|han|haanji|haan ji|ha ji|ji haan|ji|theek hai|thik hai|theek h|thik h|chalega|chalo|kar do|kardo|kar dijiye|karo|ho jaye|bilkul|pakka|done)\b/i;

/** Refusals, hesitation and anything that changes the order mean "not a confirmation". */
const NOT_A_CONFIRMATION =
  /\b(no|nope|nah|not now|not yet|don'?t|dont|do not|cancel|stop|wait|hold on|hold off|later|never ?mind|nahi|nahin|mat|ruko|rukiye|abhi nahi|but|instead|change|swap|replace|remove|add|also|another|more|less|extra|without|make it|actually|what|which|how|why)\b/i;

export function normalizeUtterance(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, (emoji) => (emoji === '👍' || emoji === '✅' ? ' yes ' : ' '))
    .replace(/[.!,;:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True only for a short, unambiguous yes ("yes", "haan kar do", "ok place it", "confirm ₹2,401"). */
export function isExplicitConfirmation(text: string | undefined | null): boolean {
  if (!text) return false;
  const t = normalizeUtterance(text);
  if (!t || t.length > 120 || t.includes('?')) return false;
  if (NOT_A_CONFIRMATION.test(t)) return false;
  return AFFIRMATIVE.test(t);
}
