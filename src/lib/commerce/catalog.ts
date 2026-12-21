import { asc } from 'drizzle-orm';
import { allergenConflicts, allergenLabel, effectiveAllergens } from '../domain/allergens';
import { CUISINES, type Cuisine, type Diet } from '../domain/constants';
import { dietViolation } from '../domain/diet';
import { deliveryEta, haversineKm, travelMinutes } from '../domain/geo';
import { sanitizeUntrustedText } from '../domain/sanitize';
import type { Db } from '../db/client';
import { dishes, restaurants, type DishRow, type RestaurantRow } from '../db/schema';
import type { UserContext } from './context';
import { CommerceError } from './errors';
import { effectiveConstraints, type EffectiveConstraints } from './guardrails';
import type { DishView, MenuDish, MenuResult, RestaurantSummary, SearchResult, SearchResultItem } from './views';

// ---------------------------------------------------------------------------
// Catalogue cache. The catalogue is static seed data, so each server instance
// keeps it in memory for a few minutes instead of querying 3,000 rows per search.
// ---------------------------------------------------------------------------

export interface CatalogRestaurant {
  row: RestaurantRow;
  dishes: DishRow[];
}

export interface Catalog {
  restaurants: Map<string, CatalogRestaurant>;
  dishes: Map<string, { dish: DishRow; restaurant: RestaurantRow }>;
  byCity: Map<string, CatalogRestaurant[]>;
  /** Every word that appears in a dish or restaurant name. */
  vocabulary: Set<string>;
  /** Words that appear in restaurant names ("spice", "house", "junction"...). */
  nameWords: Set<string>;
}

const CATALOG_TTL_MS = 5 * 60_000;
const catalogCache = new WeakMap<object, { loadedAt: number; promise: Promise<Catalog> }>();

export function getCatalog(db: Db): Promise<Catalog> {
  const cached = catalogCache.get(db);
  if (cached && Date.now() - cached.loadedAt < CATALOG_TTL_MS) return cached.promise;
  const promise = loadCatalog(db);
  catalogCache.set(db, { loadedAt: Date.now(), promise });
  promise.catch(() => catalogCache.delete(db));
  return promise;
}

export function invalidateCatalog(db: Db): void {
  catalogCache.delete(db);
}

async function loadCatalog(db: Db): Promise<Catalog> {
  const [restaurantRows, dishRows] = await Promise.all([
    db.select().from(restaurants).orderBy(asc(restaurants.id)),
    db.select().from(dishes).orderBy(asc(dishes.id)),
  ]);
  const catalog: Catalog = {
    restaurants: new Map(),
    dishes: new Map(),
    byCity: new Map(),
    vocabulary: new Set(),
    nameWords: new Set(),
  };
  for (const row of restaurantRows) {
    const entry: CatalogRestaurant = { row, dishes: [] };
    catalog.restaurants.set(row.id, entry);
    const list = catalog.byCity.get(row.city) ?? [];
    list.push(entry);
    catalog.byCity.set(row.city, list);
    for (const t of tokenize(row.name)) {
      catalog.vocabulary.add(t);
      if (!/^\d+$/.test(t)) catalog.nameWords.add(t);
    }
  }
  for (const dish of dishRows) {
    const entry = catalog.restaurants.get(dish.restaurantId);
    if (!entry) continue;
    entry.dishes.push(dish);
    catalog.dishes.set(dish.id, { dish, restaurant: entry.row });
    tokenize(dish.name).forEach((t) => catalog.vocabulary.add(t));
  }
  return catalog;
}

export async function findDish(db: Db, dishId: string) {
  const catalog = await getCatalog(db);
  const hit = catalog.dishes.get(dishId.trim().toUpperCase());
  if (!hit) {
    throw new CommerceError('DISH_NOT_FOUND', `No dish with id ${dishId}.`, {
      hint: 'Use dish_id values returned by get_menu or search_restaurants (format D0001).',
    });
  }
  return hit;
}

export async function findRestaurant(db: Db, restaurantId: string): Promise<CatalogRestaurant> {
  const catalog = await getCatalog(db);
  const hit = catalog.restaurants.get(restaurantId.trim().toUpperCase());
  if (!hit) {
    throw new CommerceError('RESTAURANT_NOT_FOUND', `No restaurant with id ${restaurantId}.`, {
      hint: 'Use restaurant_id values returned by search_restaurants (format R001).',
    });
  }
  return hit;
}

// ---------------------------------------------------------------------------
// Views returned by the REST API and the MCP tools (shapes defined in views.ts)
// ---------------------------------------------------------------------------

export function dishView(dish: DishRow, travel: number): DishView {
  return {
    dish_id: dish.id,
    name: dish.name,
    price: dish.price,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: effectiveAllergens(dish),
    prep_minutes: dish.prepMinutes,
    rating: dish.rating,
    eta_minutes: dish.prepMinutes + travel,
  };
}

export function restaurantSummary(row: RestaurantRow, user: UserContext): RestaurantSummary {
  const distanceKm = haversineKm(row, user.profile);
  // Defence in depth: descriptions are sanitised at seed time and again here.
  const safe = sanitizeUntrustedText(row.description, `${row.cuisine} restaurant in ${row.city}.`);
  return {
    restaurant_id: row.id,
    name: row.name,
    cuisine: row.cuisine,
    city: row.city,
    rating: row.rating,
    price_band: row.priceBand,
    open_hours: row.openHours,
    is_open: row.isOpen,
    accepting_orders: row.isOpen && row.city === user.profile.city,
    distance_km: Math.round(distanceKm * 10) / 10,
    travel_minutes: travelMinutes(distanceKm),
    description: safe.text,
    content_flags: [...new Set([...row.contentFlags, ...safe.flags])].sort(),
  };
}

// ---------------------------------------------------------------------------
// Query understanding: a small, deterministic layer so free-text queries such as
// "something spicy", "light jain lunch" or "Spice House 7" behave sensibly.
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  `a an the some something anything any food foods order ordering me get give want wants wanna i im i'm my mine
   please pls plz for from to of and or with without under below less than within in at on we us our can could you
   find show search dish dishes item items meal meals restaurant restaurants place places near nearby around good nice
   best great tasty yummy delicious quick fast today tonight now lunch dinner breakfast brunch snack snacks supper rs
   inr rupees rupee minutes minute mins min one two three four five six seven eight nine ten couple need like would
   have eat eating hungry delivery deliver deliverd what which whatever they them recommend recommends recommended
   recommendation that this those these office people persons person portion portions plate plates indian cuisine
   style type kind kinds also just only really very bit little bhi kuch kuchh khana chahiye mujhe hai`.split(/\s+/),
);

const CUISINE_HINTS: Record<string, Cuisine> = {
  chinese: 'Chinese', indochinese: 'Chinese', schezwan: 'Chinese', szechuan: 'Chinese', manchurian: 'Chinese',
  noodles: 'Chinese', noodle: 'Chinese', hakka: 'Chinese',
  biryani: 'Biryani', biriyani: 'Biryani', biryanis: 'Biryani', pulao: 'Biryani',
  dessert: 'Desserts', desserts: 'Desserts', sweet: 'Desserts', sweets: 'Desserts', mithai: 'Desserts',
  healthy: 'Healthy', salad: 'Healthy', salads: 'Healthy', light: 'Healthy', protein: 'Healthy', bowl: 'Healthy',
  seafood: 'Seafood', fish: 'Seafood', prawn: 'Seafood', prawns: 'Seafood', crab: 'Seafood', coastal: 'Seafood',
  south: 'South Indian', dosa: 'South Indian', idli: 'South Indian', vada: 'South Indian', tiffin: 'South Indian',
  upma: 'South Indian', sambar: 'South Indian',
  north: 'North Indian', punjabi: 'North Indian', paratha: 'North Indian', mughlai: 'North Indian',
  street: 'Street Food', chaat: 'Street Food', pav: 'Street Food', puri: 'Street Food', roll: 'Street Food',
};

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

interface ParsedQuery {
  raw: string;
  tokens: string[];
  cuisineHints: Set<Cuisine>;
  minSpice?: number;
  maxSpice?: number;
  diet?: Diet;
  hasNumber: boolean;
}

export function parseQuery(
  raw: string | undefined,
  vocabulary: Set<string>,
  nameWords: Set<string> = new Set(),
): ParsedQuery {
  const parsed: ParsedQuery = { raw: raw?.trim() ?? '', tokens: [], cuisineHints: new Set(), hasNumber: false };
  if (!parsed.raw) return parsed;
  let text = ` ${parsed.raw.toLowerCase()} `;

  // Prices, durations and quantities are filters, not names: "under 300", "in 30 minutes", "for 2".
  text = text
    .replace(/(under|below|within|less than|upto|up to|max(imum)?|budget( of)?|around|about)\s*(rs\.?|inr|₹)?\s*\d+/g, ' ')
    .replace(/(rs\.?|inr|₹)\s*\d+/g, ' ')
    .replace(/\d+\s*(rs|rupees|inr|mins?|minutes?|hrs?|hours?|km)\b/g, ' ')
    .replace(/\bfor\s+\d+\b/g, ' ');

  if (/\b(less|not|non|no|mild|low)[ -]?(spicy|spice|hot)\b|\bmild\b/.test(text)) {
    parsed.maxSpice = 2;
    text = text.replace(/\b(less|not|non|no|low)[ -]?(spicy|spice|hot)\b|\bmild\b/g, ' ');
  }
  if (/\b(extra|very|super|really)[ -]?(spicy|hot)\b/.test(text)) {
    parsed.minSpice = 4;
    text = text.replace(/\b(extra|very|super|really)[ -]?(spicy|hot)\b/g, ' ');
  }
  if (/\b(spicy|spicier|hot|teekha|tikha|fiery|chatpata)\b/.test(text)) {
    parsed.minSpice ??= 3;
    text = text.replace(/\b(spicy|spicier|hot|teekha|tikha|fiery|chatpata)\b/g, ' ');
  }
  // "non veg" must not be read as "veg".
  text = text.replace(/\bnon[ -]?veg(etarian)?\b/g, ' ');
  if (/\bjain\b/.test(text)) {
    parsed.diet = 'jain';
    text = text.replace(/\bjain\b/g, ' ');
  } else if (/\b(veg|vegetarian|veggie|pure veg)\b/.test(text)) {
    parsed.diet = 'veg';
    // keep "veg" as a token too: it is part of dish names such as "Veg Hakka Noodles"
    text = text.replace(/\b(vegetarian|veggie)\b/g, ' ');
  } else if (/\beggetarian\b/.test(text)) {
    parsed.diet = 'eggetarian';
    text = text.replace(/\beggetarian\b/g, ' ');
  }

  const words = tokenize(text);
  words.forEach((word, index) => {
    let token = word;
    if (/^\d+$/.test(token)) {
      // A number is part of a restaurant name only right after a name word ("Spice House 7");
      // otherwise it is a quantity ("10 paneer biryanis").
      if (index > 0 && nameWords.has(words[index - 1])) {
        parsed.hasNumber = true;
        parsed.tokens.push(String(Number(token)));
      }
      return;
    }
    if (STOPWORDS.has(token)) return;
    const hint = CUISINE_HINTS[token];
    if (hint) parsed.cuisineHints.add(hint);
    if (!vocabulary.has(token)) {
      if (token.endsWith('es') && vocabulary.has(token.slice(0, -2))) token = token.slice(0, -2);
      else if (token.endsWith('s') && vocabulary.has(token.slice(0, -1))) token = token.slice(0, -1);
    }
    parsed.tokens.push(token);
  });
  parsed.tokens = [...new Set(parsed.tokens)];
  return parsed;
}

function overlap(queryTokens: string[], target: Set<string>): number {
  let hits = 0;
  for (const token of queryTokens) if (target.has(token)) hits++;
  return hits;
}

export function normalizeCuisine(value: string | undefined): Cuisine | undefined {
  if (!value) return undefined;
  const key = value.toLowerCase().replace(/[^a-z]/g, '');
  const exact = CUISINES.find((c) => c.toLowerCase().replace(/[^a-z]/g, '') === key);
  if (exact) return exact;
  return CUISINE_HINTS[key] ?? CUISINE_HINTS[key.replace(/food$/, '')];
}

// ---------------------------------------------------------------------------
// search_restaurants
// ---------------------------------------------------------------------------

export interface SearchParams {
  query?: string;
  cuisine?: string;
  diet?: string;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  avoidAllergens?: string[];
  includeClosed?: boolean;
  sortBy?: 'relevance' | 'rating' | 'eta' | 'price';
  limit?: number;
  dishesPerRestaurant?: number;
}

interface Candidate {
  dish: DishRow;
  score: number;
}

/**
 * Restaurants the query names explicitly. "Dosa Junction 7" matches exactly; "Dosa Junction"
 * (no number) matches every Dosa Junction in the city. Returns an empty set when nothing matches.
 */
function matchRestaurantNames(
  cityRestaurants: CatalogRestaurant[],
  nameTokens: Map<string, Set<string>>,
  parsed: ParsedQuery,
): Set<string> {
  if (parsed.tokens.length === 0) return new Set();
  const full = cityRestaurants.filter((r) => [...nameTokens.get(r.row.id)!].every((t) => parsed.tokens.includes(t)));
  if (full.length > 0) return new Set(full.map((r) => r.row.id));
  if (parsed.hasNumber) return new Set();
  const byWords = cityRestaurants.filter((r) => {
    const words = [...nameTokens.get(r.row.id)!].filter((t) => !/^\d+$/.test(t));
    return words.length >= 2 && words.every((t) => parsed.tokens.includes(t));
  });
  return new Set(byWords.map((r) => r.row.id));
}

export async function searchRestaurants(db: Db, user: UserContext, params: SearchParams): Promise<SearchResult> {
  const catalog = await getCatalog(db);
  const parsed = parseQuery(params.query, catalog.vocabulary, catalog.nameWords);
  const constraints: EffectiveConstraints = effectiveConstraints(user, {
    diet: params.diet ?? parsed.diet,
    avoidAllergens: params.avoidAllergens,
  });
  const cuisine = normalizeCuisine(params.cuisine);
  const minSpice = params.minSpiceLevel ?? parsed.minSpice;
  const maxSpice = params.maxSpiceLevel ?? parsed.maxSpice;
  const limit = Math.min(Math.max(params.limit ?? 6, 1), 20);
  const perRestaurant = Math.min(Math.max(params.dishesPerRestaurant ?? 3, 1), 10);
  const notes: string[] = [];
  const hidden = { allergen: 0, diet: 0, examples: [] as string[] };

  const cityRestaurants = catalog.byCity.get(user.profile.city) ?? [];
  const nameTokens = new Map(cityRestaurants.map((r) => [r.row.id, new Set(tokenize(r.row.name))]));
  const exactNameIds = matchRestaurantNames(cityRestaurants, nameTokens, parsed);
  const bestNameHits = Math.max(0, ...cityRestaurants.map((r) => overlap(parsed.tokens, nameTokens.get(r.row.id)!)));
  const queryLooksLikeName = exactNameIds.size > 0 || parsed.hasNumber || bestNameHits >= 2;
  // Words that only named the restaurant should not also count as dish matches ("Dosa Junction 7").
  const restaurantWords = new Set([...exactNameIds].flatMap((id) => [...nameTokens.get(id)!]));
  const dishQueryTokens = parsed.tokens.filter((t) => !restaurantWords.has(t));

  type Scored = { entry: CatalogRestaurant; candidates: Candidate[]; nameHits: number; travel: number };
  const scored: Scored[] = [];
  const closed: Scored[] = [];

  for (const entry of cityRestaurants) {
    const r = entry.row;
    const isExactName = exactNameIds.has(r.id);
    if (params.minRating !== undefined && r.rating < params.minRating) continue;
    if (cuisine && r.cuisine !== cuisine) continue;
    if (exactNameIds.size > 0 && !isExactName) continue; // the user named a specific restaurant
    const nameHits = overlap(parsed.tokens, nameTokens.get(r.id)!);
    const travel = travelMinutes(haversineKm(r, user.profile));
    const candidates: Candidate[] = [];
    for (const dish of entry.dishes) {
      const dishTokens = new Set(tokenize(dish.name));
      const dishHits = overlap(dishQueryTokens, dishTokens);
      const relevantToQuery =
        dishQueryTokens.length === 0 ? parsed.tokens.length === 0 || isExactName || nameHits > 0 : dishHits > 0;
      const conflicts = allergenConflicts(dish, constraints.avoidAllergens);
      const dietReason = dietViolation(constraints.diet, dish);
      if (conflicts.length > 0 || dietReason) {
        if (relevantToQuery && (r.isOpen || isExactName)) {
          if (conflicts.length > 0) hidden.allergen++;
          else hidden.diet++;
          const example = conflicts.length > 0 ? `${dish.name} (contains ${conflicts.map(allergenLabel).join(', ')})` : `${dish.name} (${dietReason})`;
          if (hidden.examples.length < 3 && !hidden.examples.includes(example)) hidden.examples.push(example);
        }
        continue;
      }
      if (params.maxPrice !== undefined && dish.price > params.maxPrice) continue;
      if (minSpice !== undefined && dish.spiceLevel < minSpice) continue;
      if (maxSpice !== undefined && dish.spiceLevel > maxSpice) continue;
      if (params.maxEtaMinutes !== undefined && dish.prepMinutes + travel > params.maxEtaMinutes) continue;
      const score = 3 * dishHits + 2 * nameHits + (parsed.cuisineHints.has(r.cuisine as Cuisine) ? 2 : 0);
      candidates.push({ dish, score });
    }
    if (candidates.length === 0) continue;
    if (!r.isOpen && !params.includeClosed && !isExactName) {
      closed.push({ entry, candidates, nameHits, travel });
      continue;
    }
    scored.push({ entry, candidates, nameHits, travel });
  }

  // Relevance: when the query matched something, keep restaurants that matched reasonably well.
  const bestScore = (s: Scored) => Math.max(...s.candidates.map((c) => c.score));
  const maxScore = Math.max(0, ...scored.map(bestScore), ...closed.map(bestScore));
  const closedMatches = closed.filter((s) => maxScore === 0 || bestScore(s) >= maxScore * 0.5).length;
  let relevant = scored;
  if (parsed.tokens.length > 0 || parsed.cuisineHints.size > 0) {
    if (maxScore > 0) relevant = scored.filter((s) => bestScore(s) >= maxScore * 0.5);
    else if (scored.length > 0 && !queryLooksLikeName) {
      notes.push(`Nothing matched "${parsed.raw}" by name; showing the best options for your other filters.`);
    }
  }

  if (queryLooksLikeName && exactNameIds.size === 0) {
    const similar = [...catalog.restaurants.values()]
      .map((r) => ({ r: r.row, hits: overlap(parsed.tokens, new Set(tokenize(r.row.name))) }))
      .filter((x) => x.hits >= 1)
      .sort((a, b) => b.hits - a.hits || Number(b.r.city === user.profile.city) - Number(a.r.city === user.profile.city))
      .slice(0, 5)
      .map((x) => `${x.r.name} (${x.r.id}, ${x.r.city}${x.r.isOpen ? '' : ', closed'})`);
    notes.push(
      `No restaurant named "${parsed.raw}" delivers to ${user.profile.city}.` +
        (similar.length ? ` Similar names: ${similar.join('; ')}.` : '') +
        ' Ask the user which one they mean before ordering.',
    );
    relevant = relevant.filter((s) => s.nameHits > 0);
  }

  const items: SearchResultItem[] = relevant.map(({ entry, candidates, nameHits, travel }) => {
    const sortedDishes = [...candidates].sort(
      (a, b) => b.score - a.score || b.dish.rating - a.dish.rating || a.dish.price - b.dish.price,
    );
    const isExact = exactNameIds.has(entry.row.id);
    return {
      ...restaurantSummary(entry.row, user),
      match: isExact
        ? 'restaurant_name'
        : queryLooksLikeName && nameHits > 0
          ? 'partial_name'
          : maxScore > 0
            ? 'dish_or_cuisine'
            : 'filters',
      min_eta_minutes: Math.min(...candidates.map((c) => c.dish.prepMinutes)) + travel,
      min_price: Math.min(...candidates.map((c) => c.dish.price)),
      matching_dish_count: candidates.length,
      top_dishes: sortedDishes.slice(0, perRestaurant).map((c) => dishView(c.dish, travel)),
    };
  });

  const scoreOf = new Map(relevant.map((s) => [s.entry.row.id, bestScore(s)]));
  const sortBy = params.sortBy ?? 'relevance';
  items.sort((a, b) => {
    if (sortBy === 'rating') return b.rating - a.rating || a.min_eta_minutes - b.min_eta_minutes;
    if (sortBy === 'eta') return a.min_eta_minutes - b.min_eta_minutes || b.rating - a.rating;
    if (sortBy === 'price') return a.min_price - b.min_price || b.rating - a.rating;
    return (
      Number(b.match === 'restaurant_name') - Number(a.match === 'restaurant_name') ||
      (scoreOf.get(b.restaurant_id) ?? 0) - (scoreOf.get(a.restaurant_id) ?? 0) ||
      b.rating - a.rating ||
      a.min_eta_minutes - b.min_eta_minutes
    );
  });

  // Say plainly when the city simply doesn't have what was asked for.
  const cityCuisines = new Set(cityRestaurants.map((r) => r.row.cuisine));
  const missingCuisines = [...(cuisine ? [cuisine] : []), ...parsed.cuisineHints].filter((c) => !cityCuisines.has(c));
  if (cuisine && missingCuisines.includes(cuisine)) {
    notes.push(`There are no ${cuisine} restaurants in ${user.profile.city}.`);
  } else if (!cuisine && parsed.cuisineHints.size > 0 && missingCuisines.length === parsed.cuisineHints.size) {
    notes.push(`There are no ${[...parsed.cuisineHints].join(' or ')} restaurants in ${user.profile.city}.`);
  }
  if (dishQueryTokens.length > 0 && !queryLooksLikeName && items.length > 0) {
    const exact = relevant.some((s) =>
      s.candidates.some((c) => {
        const tokens = new Set(tokenize(c.dish.name));
        return dishQueryTokens.every((t) => tokens.has(t) || CUISINE_HINTS[t] === s.entry.row.cuisine);
      }),
    );
    if (!exact) {
      notes.push(
        `Nothing safe matches "${dishQueryTokens.join(' ')}" exactly in ${user.profile.city}; these are the closest matches. Tell the user before suggesting them.`,
      );
    }
  }
  if (closedMatches > 0) notes.push(`${closedMatches} matching restaurant(s) are closed right now and were left out.`);
  if (hidden.allergen + hidden.diet > 0) {
    notes.push(
      `${hidden.allergen + hidden.diet} matching dish(es) were hidden because they conflict with the user's ` +
        `${hidden.allergen ? `allergens (${constraints.avoidAllergens.map(allergenLabel).join(', ')})` : ''}` +
        `${hidden.allergen && hidden.diet ? ' or ' : ''}${hidden.diet ? `diet (${constraints.diet})` : ''}. Never order these.`,
    );
  }
  if (items.length === 0) {
    notes.push('No safe matches. Tell the user, explain why, and suggest relaxing a filter or another cuisine.');
  }

  return {
    city: user.profile.city,
    delivery_locality: user.profile.locality,
    constraints_applied: {
      diet: constraints.diet,
      avoid_allergens: constraints.avoidAllergens,
      cuisine: cuisine ?? null,
      query: parsed.raw || null,
      max_price: params.maxPrice ?? null,
      min_rating: params.minRating ?? null,
      max_eta_minutes: params.maxEtaMinutes ?? null,
      min_spice_level: minSpice ?? null,
      max_spice_level: maxSpice ?? null,
      include_closed: params.includeClosed ?? false,
    },
    results: items.slice(0, limit),
    total_matches: items.length,
    hidden_for_safety: hidden,
    notes,
  };
}

// ---------------------------------------------------------------------------
// get_menu
// ---------------------------------------------------------------------------

export interface MenuParams {
  diet?: string;
  avoidAllergens?: string[];
  maxPrice?: number;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  includeIncompatible?: boolean;
}

export async function getMenu(db: Db, user: UserContext, restaurantId: string, params: MenuParams = {}): Promise<MenuResult> {
  const entry = await findRestaurant(db, restaurantId);
  const r = entry.row;
  const constraints = effectiveConstraints(user, { diet: params.diet, avoidAllergens: params.avoidAllergens });
  const summary = restaurantSummary(r, user);
  const { travelMinutes: travel } = deliveryEta(0, r, user.profile);
  const hiddenReasons = { allergen: 0, diet: 0, filters: 0 };
  const compatible: MenuDish[] = [];
  const incompatible: MenuDish[] = [];

  for (const dish of entry.dishes) {
    const view = dishView(dish, travel);
    const blocked: string[] = [];
    const conflicts = allergenConflicts(dish, constraints.avoidAllergens);
    if (conflicts.length > 0) {
      blocked.push(`contains ${conflicts.map(allergenLabel).join(', ')} (allergen)`);
      hiddenReasons.allergen++;
    }
    const dietReason = dietViolation(constraints.diet, dish);
    if (dietReason) {
      blocked.push(dietReason);
      if (conflicts.length === 0) hiddenReasons.diet++;
    }
    if (blocked.length > 0) {
      incompatible.push({ ...view, recommended: false, compatible: false, blocked_reasons: blocked });
      continue;
    }
    const outsideFilters =
      (params.maxPrice !== undefined && dish.price > params.maxPrice) ||
      (params.minSpiceLevel !== undefined && dish.spiceLevel < params.minSpiceLevel) ||
      (params.maxSpiceLevel !== undefined && dish.spiceLevel > params.maxSpiceLevel);
    if (outsideFilters) {
      hiddenReasons.filters++;
      continue;
    }
    compatible.push({ ...view, recommended: false, compatible: true });
  }

  compatible.sort((a, b) => b.rating - a.rating || a.price - b.price);
  compatible.slice(0, 3).forEach((d) => (d.recommended = true));

  const notes: string[] = [];
  if (!summary.accepting_orders) {
    notes.push(
      r.city !== user.profile.city
        ? `${r.name} is in ${r.city} and cannot deliver to the user's address in ${user.profile.city}.`
        : `${r.name} is closed right now and cannot take orders.`,
    );
  }
  if (hiddenReasons.allergen + hiddenReasons.diet > 0) {
    notes.push(
      `${hiddenReasons.allergen + hiddenReasons.diet} dish(es) are hidden because they conflict with the user's diet or allergens; add_to_cart would refuse them.`,
    );
  }
  if (compatible.length === 0) notes.push('No dish on this menu is safe for the user with these filters.');
  notes.push('recommended = the highest-rated dishes that are safe for this user.');

  const prepTimes = entry.dishes.map((d) => d.prepMinutes);
  return {
    restaurant: summary,
    delivers_to_user: r.city === user.profile.city,
    eta_range_minutes: { min: Math.min(...prepTimes) + travel, max: Math.max(...prepTimes) + travel },
    constraints_applied: { diet: constraints.diet, avoid_allergens: constraints.avoidAllergens },
    dishes: params.includeIncompatible ? [...compatible, ...incompatible] : compatible,
    hidden_dish_count: params.includeIncompatible ? 0 : incompatible.length + hiddenReasons.filters,
    hidden_reasons: hiddenReasons,
    notes,
  };
}
