import { KNOWN_ALLERGENS } from './constants';

/**
 * Synonyms people (and LLMs) use for the allergens in the dataset.
 * "nuts" is ambiguous, so it maps to both peanut and tree_nut: we prefer a false block over a reaction.
 */
const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ['peanut'],
  peanuts: ['peanut'],
  groundnut: ['peanut'],
  groundnuts: ['peanut'],
  moongphali: ['peanut'],
  nut: ['peanut', 'tree_nut'],
  nuts: ['peanut', 'tree_nut'],
  tree_nut: ['tree_nut'],
  tree_nuts: ['tree_nut'],
  treenut: ['tree_nut'],
  treenuts: ['tree_nut'],
  cashew: ['tree_nut'],
  cashews: ['tree_nut'],
  kaju: ['tree_nut'],
  almond: ['tree_nut'],
  almonds: ['tree_nut'],
  badam: ['tree_nut'],
  pistachio: ['tree_nut'],
  pistachios: ['tree_nut'],
  walnut: ['tree_nut'],
  walnuts: ['tree_nut'],
  dairy: ['dairy'],
  milk: ['dairy'],
  lactose: ['dairy'],
  paneer: ['dairy'],
  cheese: ['dairy'],
  ghee: ['dairy'],
  butter: ['dairy'],
  curd: ['dairy'],
  gluten: ['gluten'],
  wheat: ['gluten'],
  maida: ['gluten'],
  atta: ['gluten'],
  soy: ['soy'],
  soya: ['soy'],
  soybean: ['soy'],
  soybeans: ['soy'],
  soy_sauce: ['soy'],
  egg: ['egg'],
  eggs: ['egg'],
  anda: ['egg'],
  shellfish: ['shellfish'],
  prawn: ['shellfish'],
  prawns: ['shellfish'],
  shrimp: ['shellfish'],
  crab: ['shellfish'],
  lobster: ['shellfish'],
  fish: ['fish'],
};

/** Normalises a list of allergen strings: lowercases, maps synonyms, de-duplicates. Unknown names are kept. */
export function normalizeAllergens(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const out = new Set<string>();
  for (const raw of values) {
    if (typeof raw !== 'string') continue;
    const key = raw
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_')
      .replace(/[^a-z0-9_]/g, '');
    if (!key) continue;
    const mapped = ALLERGEN_SYNONYMS[key] ?? ALLERGEN_SYNONYMS[key.replace(/_?allergy$/, '')];
    if (mapped) mapped.forEach((a) => out.add(a));
    else out.add(key.slice(0, 40));
  }
  return [...out].sort();
}

/**
 * Allergens implied by a dish name, used as a second line of defence in case the
 * dataset's allergen list is incomplete (for example "Prawn ..." must contain shellfish).
 */
const NAME_IMPLIES: Array<[RegExp, string]> = [
  [/\b(prawn|prawns|shrimp|crab|lobster)\b/i, 'shellfish'],
  [/\bfish\b/i, 'fish'],
  [/\b(egg|omelette|omelet)\b/i, 'egg'],
  [/\b(paneer|cheese|butter|malai|rasmalai|makhani|kheer|lassi)\b/i, 'dairy'],
  [/\b(peanut|groundnut)\b/i, 'peanut'],
  [/\b(cashew|kaju|almond|badam|pista|pistachio|walnut)\b/i, 'tree_nut'],
];

export function impliedAllergens(dishName: string): string[] {
  return NAME_IMPLIES.filter(([re]) => re.test(dishName)).map(([, allergen]) => allergen);
}

/** Dataset allergens plus anything implied by the name. */
export function effectiveAllergens(dish: { name: string; allergens: readonly string[] }): string[] {
  return [...new Set([...dish.allergens, ...impliedAllergens(dish.name)])].sort();
}

/** Returns the allergens from `avoid` that the dish contains. */
export function allergenConflicts(dish: { name: string; allergens: readonly string[] }, avoid: readonly string[]): string[] {
  if (avoid.length === 0) return [];
  const contains = new Set(effectiveAllergens(dish));
  return avoid.filter((a) => contains.has(a));
}

export function allergenLabel(allergen: string): string {
  return allergen === 'tree_nut' ? 'tree nuts' : allergen.replace(/_/g, ' ');
}

export function isKnownAllergen(value: string): boolean {
  return (KNOWN_ALLERGENS as readonly string[]).includes(value);
}
