import type { ModelMessage } from 'ai';
import type { Diet } from '../domain/constants';
import { normalizeAllergens } from '../domain/allergens';
import { strictestDiet } from '../domain/diet';

const ALLERGEN_WORDS =
  /\b(peanuts?|groundnuts?|nuts?|tree[ _-]?nuts?|cashews?|almonds?|dairy|milk|lactose|gluten|wheat|soy|soya|eggs?|shellfish|prawns?|shrimp|fish)\b/gi;

/** Explicit restrictions accumulate across user turns; chat cannot relax profile safety. */
export function statedConstraints(messages: ModelMessage[]): { diet?: Diet; avoidAllergens: string[] } {
  let diet: Diet | undefined;
  const allergens: string[] = [];
  for (const message of messages) {
    if (message.role !== 'user') continue;
    const text =
      typeof message.content === 'string'
        ? message.content
        : message.content.map((part) => (part.type === 'text' ? part.text : '')).join(' ');
    for (const match of text.matchAll(ALLERGEN_WORDS)) {
      const before = text.slice(Math.max(0, match.index! - 80), match.index);
      const after = text.slice(match.index! + match[0].length, match.index! + match[0].length + 24);
      if (
        /\b(?:no|without|avoid|allergic(?: to)?|allergy(?: to)?|free of)\s+[\w,\s-]*$/i.test(before) ||
        /^\s*(?:[- ]free\b|allerg(?:y|ic)\b|intoleran[ct]\b)/i.test(after)
      )
        allergens.push(match[0]);
    }
    const words = text.replace(/\bnon[ -]?veg(?:etarian)?\b/gi, '');
    const requested: Diet | undefined = /\bjain\b/i.test(words)
      ? 'jain'
      : /\b(?:vegetarian|veg)\b/i.test(words)
        ? 'veg'
        : /\beggetarian\b/i.test(words)
          ? 'eggetarian'
          : undefined;
    if (requested) diet = diet ? strictestDiet(diet, requested) : requested;
  }
  return { diet, avoidAllergens: normalizeAllergens(allergens) };
}
