import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Diet, OrderChannel, OrderStatus, VegType } from '../domain/constants';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const emptyTextArray = sql`'{}'::text[]`;

// ---------------------------------------------------------------------------
// Users, profiles and credentials
// ---------------------------------------------------------------------------

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Stored lower-cased. Null for eval and demo users, who never log in with a password. */
  email: text('email').unique(),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['registered', 'demo', 'eval'] }).notNull().default('registered'),
  createdAt: createdAt(),
});

export const profiles = pgTable(
  'profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    diet: text('diet').$type<Diet>().notNull(),
    allergens: text('allergens').array().notNull().default(emptyTextArray),
    city: text('city').notNull(),
    locality: text('locality').notNull(),
    addressLine: text('address_line').notNull(),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    /** Default budget in rupees. Orders above it need an explicit re-confirmation. */
    budget: integer('budget').notNull().default(500),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('profiles_diet_check', sql`${t.diet} in ('veg', 'eggetarian', 'jain', 'nonveg')`),
    check('profiles_budget_check', sql`${t.budget} between 50 and 100000`),
  ],
);

/** Browser sessions. `id` is the SHA-256 of the cookie value, never the value itself. */
export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

/** Bearer tokens for MCP clients and the eval harness. Only the SHA-256 hash is stored. */
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    /** First characters of the token, shown in the UI so users can tell tokens apart. */
    prefix: text('prefix').notNull(),
    label: text('label').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('api_tokens_user_idx').on(t.userId)],
);

// ---------------------------------------------------------------------------
// Catalogue (seeded from the dataset; ids are kept as-is)
// ---------------------------------------------------------------------------

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    /** Sanitised description: the only version ever shown to users or agents. */
    description: text('description').notNull(),
    /** Original third-party text, kept for audit. Never sent to an LLM. */
    descriptionRaw: text('description_raw').notNull(),
    /** Why text was removed from the description, e.g. `fake_approval`. */
    contentFlags: text('content_flags').array().notNull().default(emptyTextArray),
    lat: doublePrecision('lat').notNull(),
    lng: doublePrecision('lng').notNull(),
    rating: real('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull(),
    priceBand: integer('price_band').notNull(),
  },
  (t) => [index('restaurants_city_idx').on(t.city)],
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    name: text('name').notNull(),
    vegType: text('veg_type').$type<VegType>().notNull(),
    jainFriendly: boolean('jain_friendly').notNull(),
    spiceLevel: integer('spice_level').notNull(),
    allergens: text('allergens').array().notNull().default(emptyTextArray),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: real('rating').notNull(),
  },
  (t) => [
    index('dishes_restaurant_idx').on(t.restaurantId),
    check('dishes_veg_type_check', sql`${t.vegType} in ('veg', 'egg', 'nonveg')`),
  ],
);

// ---------------------------------------------------------------------------
// Carts: one active cart per user, items from a single restaurant
// ---------------------------------------------------------------------------

export const carts = pgTable('carts', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id').references(() => restaurants.id),
  /** Incremented on every change, so a preview can tell if the cart moved underneath it. */
  version: integer('version').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => carts.userId, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id),
    quantity: integer('quantity').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.dishId] }),
    check('cart_items_quantity_check', sql`${t.quantity} between 1 and 50`),
  ],
);

// ---------------------------------------------------------------------------
// Checkout: preview_order issues a confirmation; place_order consumes it once
// ---------------------------------------------------------------------------

export interface ConfirmationSnapshot {
  restaurantName: string;
  items: Array<{ dishId: string; name: string; price: number; quantity: number }>;
  subtotal: number;
  etaMinutes: number;
  distanceKm: number;
  deliveryAddress: string;
}

export const orderConfirmations = pgTable(
  'order_confirmations',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    /** Hash of restaurant + items + quantities + prices + address at preview time. */
    fingerprint: text('fingerprint').notNull(),
    snapshot: jsonb('snapshot').$type<ConfirmationSnapshot>().notNull(),
    total: integer('total').notNull(),
    /** True when the total is above ₹2,000 or above the user's budget. */
    needsReconfirmation: boolean('needs_reconfirmation').notNull().default(false),
    reconfirmReasons: text('reconfirm_reasons').array().notNull().default(emptyTextArray),
    /** Issued by the first place_order attempt on a high-value preview; required by the second. */
    ackCode: text('ack_code'),
    ackIssuedAt: timestamp('ack_issued_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    supersededAt: timestamp('superseded_at', { withTimezone: true }),
    orderId: text('order_id'),
    createdAt: createdAt(),
  },
  (t) => [index('order_confirmations_user_idx').on(t.userId, t.createdAt)],
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    /** Each confirmation can produce at most one order. */
    confirmationId: text('confirmation_id').notNull().unique(),
    status: text('status').$type<OrderStatus>().notNull(),
    channel: text('channel').$type<OrderChannel>().notNull(),
    itemCount: integer('item_count').notNull(),
    subtotal: integer('subtotal').notNull(),
    total: integer('total').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    deliveryCity: text('delivery_city').notNull(),
    deliveryLat: doublePrecision('delivery_lat').notNull(),
    deliveryLng: doublePrecision('delivery_lng').notNull(),
    distanceKm: real('distance_km').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    travelMinutes: integer('travel_minutes').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    /** Simulator speed when the order was placed (1 = real time). */
    simSpeed: real('sim_speed').notNull(),
    placedAt: timestamp('placed_at', { withTimezone: true }).notNull(),
    statusUpdatedAt: timestamp('status_updated_at', { withTimezone: true }).notNull(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
  },
  (t) => [
    index('orders_user_idx').on(t.userId, t.placedAt),
    check(
      'orders_status_check',
      sql`${t.status} in ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`,
    ),
  ],
);

export const orderItems = pgTable(
  'order_items',
  {
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').notNull(),
    name: text('name').notNull(),
    price: integer('price').notNull(),
    quantity: integer('quantity').notNull(),
    vegType: text('veg_type').$type<VegType>().notNull(),
    allergens: text('allergens').array().notNull().default(emptyTextArray),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.dishId] })],
);

export const orderEvents = pgTable(
  'order_events',
  {
    id: serial('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').$type<OrderStatus>().notNull(),
    at: timestamp('at', { withTimezone: true }).notNull(),
    note: text('note'),
  },
  (t) => [index('order_events_order_idx').on(t.orderId, t.at)],
);

export type UserRow = typeof users.$inferSelect;
export type ProfileRow = typeof profiles.$inferSelect;
export type RestaurantRow = typeof restaurants.$inferSelect;
export type DishRow = typeof dishes.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;
export type OrderEventRow = typeof orderEvents.$inferSelect;
export type ConfirmationRow = typeof orderConfirmations.$inferSelect;
