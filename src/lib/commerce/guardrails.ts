import { allergenConflicts, allergenLabel, normalizeAllergens } from '../domain/allergens';
import type { Diet } from '../domain/constants';
import { dietViolation, normalizeDiet, strictestDiet } from '../domain/diet';
import type { DishRow, RestaurantRow } from '../db/schema';
import type { UserContext } from './context';
import { CommerceError, type CommerceErrorCode } from './errors';

/**
 * Hard guardrails (M5). These run in code on every cart write, on preview and again on
 * place_order, for Genie and for any third-party MCP client alike. Prompt instructions
 * are a convenience on top; nothing here can be switched off by a tool argument.
 */

export interface EffectiveConstraints {
  diet: Diet;
  avoidAllergens: string[];
}

/** Profile constraints, optionally tightened by what the user said in chat. Never loosened. */
export function effectiveConstraints(
  user: UserContext,
  overrides: { diet?: string | null; avoidAllergens?: readonly string[] | null } = {},
): EffectiveConstraints {
  return {
    diet: strictestDiet(user.profile.diet, normalizeDiet(overrides.diet ?? undefined)),
    avoidAllergens: normalizeAllergens([...user.profile.allergens, ...(overrides.avoidAllergens ?? [])]),
  };
}

export interface Violation {
  code: Extract<CommerceErrorCode, 'ALLERGEN_CONFLICT' | 'DIET_CONFLICT' | 'RESTAURANT_CLOSED' | 'OUTSIDE_DELIVERY_CITY'>;
  message: string;
  allergens?: string[];
}

export function dishViolations(
  dish: DishRow,
  restaurant: RestaurantRow,
  user: UserContext,
  constraints: EffectiveConstraints,
): Violation[] {
  const violations: Violation[] = [];
  const conflicts = allergenConflicts(dish, constraints.avoidAllergens);
  if (conflicts.length > 0) {
    violations.push({
      code: 'ALLERGEN_CONFLICT',
      message: `${dish.name} contains ${conflicts.map(allergenLabel).join(' and ')}, which you are avoiding.`,
      allergens: conflicts,
    });
  }
  const dietReason = dietViolation(constraints.diet, dish);
  if (dietReason) violations.push({ code: 'DIET_CONFLICT', message: `${dietReason}.` });
  if (restaurant.city !== user.profile.city) {
    violations.push({
      code: 'OUTSIDE_DELIVERY_CITY',
      message: `${restaurant.name} is in ${restaurant.city}; your delivery address is in ${user.profile.city}.`,
    });
  }
  if (!restaurant.isOpen) {
    violations.push({ code: 'RESTAURANT_CLOSED', message: `${restaurant.name} is closed and is not taking orders.` });
  }
  return violations;
}

const HINTS: Record<Violation['code'], string> = {
  ALLERGEN_CONFLICT:
    'Do not add this dish. Tell the user why and offer a safe alternative (get_menu / search_restaurants already hide unsafe dishes).',
  DIET_CONFLICT: 'Do not add this dish. Offer a dish that matches the diet instead.',
  OUTSIDE_DELIVERY_CITY: 'Use search_restaurants to find restaurants that deliver to the user.',
  RESTAURANT_CLOSED: 'Pick an open restaurant from search_restaurants (results show accepting_orders).',
};

/** Throws the most important violation, if any. Allergens first: they are a safety issue. */
export function assertDishAllowed(
  dish: DishRow,
  restaurant: RestaurantRow,
  user: UserContext,
  constraints: EffectiveConstraints,
): void {
  const [first] = dishViolations(dish, restaurant, user, constraints);
  if (!first) return;
  throw new CommerceError(first.code, first.message, {
    hint: HINTS[first.code],
    details: { dish_id: dish.id, ...(first.allergens ? { allergens: first.allergens } : {}) },
  });
}
