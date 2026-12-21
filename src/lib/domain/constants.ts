export const DIETS = ['veg', 'eggetarian', 'jain', 'nonveg'] as const;
export type Diet = (typeof DIETS)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

/** Allergens used by the dataset, plus `fish`, which we derive from dish names. */
export const KNOWN_ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish', 'fish'] as const;
export type KnownAllergen = (typeof KNOWN_ALLERGENS)[number];

export const CUISINES = [
  'South Indian',
  'North Indian',
  'Chinese',
  'Biryani',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood',
] as const;
export type Cuisine = (typeof CUISINES)[number];

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'] as const;
export type City = (typeof CITIES)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_CHANNELS = ['genie', 'mcp', 'api'] as const;
export type OrderChannel = (typeof ORDER_CHANNELS)[number];

/** Orders above this total always need a second, explicit confirmation (brief rule M5). */
export const HIGH_VALUE_THRESHOLD_INR = 2000;

export const MAX_QUANTITY_PER_ITEM = 20;
export const MAX_ITEMS_PER_CART = 50;
export const DEFAULT_BUDGET_INR = 500;
export const DEFAULT_CITY: City = 'Bengaluru';
