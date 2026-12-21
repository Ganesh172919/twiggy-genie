import { DIETS, type Diet, type VegType } from './constants';

const DIET_ALIASES: Record<string, Diet> = {
  veg: 'veg',
  vegetarian: 'veg',
  vegan: 'veg', // closest supported diet; vegans should also list dairy and egg as allergens
  pure_veg: 'veg',
  jain: 'jain',
  egg: 'eggetarian',
  eggetarian: 'eggetarian',
  eggitarian: 'eggetarian',
  ovo_vegetarian: 'eggetarian',
  nonveg: 'nonveg',
  non_veg: 'nonveg',
  non_vegetarian: 'nonveg',
  nonvegetarian: 'nonveg',
  omnivore: 'nonveg',
  any: 'nonveg',
};

/** Maps free-form diet strings ("non-veg", "Vegetarian", "jain") to a supported diet. */
export function normalizeDiet(value: unknown): Diet | null {
  if (typeof value !== 'string') return null;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return DIET_ALIASES[key] ?? null;
}

/** Higher rank = stricter. Jain is a subset of veg, veg a subset of eggetarian. */
const STRICTNESS: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

/** Combines the profile diet with a diet requested in chat. Requests can only tighten, never loosen. */
export function strictestDiet(...diets: Array<Diet | null | undefined>): Diet {
  let result: Diet = 'nonveg';
  for (const diet of diets) {
    if (diet && STRICTNESS[diet] > STRICTNESS[result]) result = diet;
  }
  return result;
}

export interface DietCheckable {
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
}

/** Returns a human-readable reason when the dish breaks the diet, otherwise null. */
export function dietViolation(diet: Diet, dish: DietCheckable): string | null {
  switch (diet) {
    case 'nonveg':
      return null;
    case 'eggetarian':
      return dish.vegType === 'nonveg' ? `${dish.name} is non-vegetarian (diet: eggetarian)` : null;
    case 'veg':
      if (dish.vegType === 'nonveg') return `${dish.name} is non-vegetarian (diet: veg)`;
      if (dish.vegType === 'egg') return `${dish.name} contains egg (diet: veg)`;
      return null;
    case 'jain':
      if (dish.vegType !== 'veg') return `${dish.name} is not vegetarian (diet: jain)`;
      if (!dish.jainFriendly) return `${dish.name} is not Jain-friendly (diet: jain)`;
      return null;
  }
}

export function dietLabel(diet: Diet): string {
  return { veg: 'Vegetarian', eggetarian: 'Eggetarian', jain: 'Jain', nonveg: 'Non-vegetarian' }[diet];
}

export function isDiet(value: unknown): value is Diet {
  return typeof value === 'string' && (DIETS as readonly string[]).includes(value);
}
