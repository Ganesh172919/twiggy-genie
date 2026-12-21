import { and, eq, sql } from 'drizzle-orm';
import { effectiveAllergens } from '../domain/allergens';
import { HIGH_VALUE_THRESHOLD_INR, MAX_ITEMS_PER_CART, MAX_QUANTITY_PER_ITEM } from '../domain/constants';
import { deliveryEta } from '../domain/geo';
import { formatInr } from '../domain/format';
import type { Db, DbOrTx } from '../db/client';
import { cartItems, carts, type DishRow, type RestaurantRow } from '../db/schema';
import { findDish, getCatalog, type Catalog } from './catalog';
import type { UserContext } from './context';
import { CommerceError } from './errors';
import { assertDishAllowed, dishViolations, effectiveConstraints } from './guardrails';
import type { AddToCartResult, CartItemView, CartView } from './views';

export interface CartLine {
  dish: DishRow;
  restaurant: RestaurantRow;
  quantity: number;
}

export interface CartState {
  restaurantId: string | null;
  version: number;
  lines: CartLine[];
}

async function ensureCart(db: DbOrTx, userId: string): Promise<void> {
  await db.insert(carts).values({ userId }).onConflictDoNothing();
}

export async function readCartState(
  db: DbOrTx,
  catalog: Catalog,
  userId: string,
  options: { forUpdate?: boolean } = {},
): Promise<CartState> {
  const cartQuery = db.select().from(carts).where(eq(carts.userId, userId));
  const [cart] = options.forUpdate ? await cartQuery.for('update') : await cartQuery;
  if (!cart) return { restaurantId: null, version: 0, lines: [] };
  const rows = await db.select().from(cartItems).where(eq(cartItems.userId, userId)).orderBy(cartItems.addedAt);
  const lines: CartLine[] = [];
  for (const row of rows) {
    const hit = catalog.dishes.get(row.dishId);
    if (hit) lines.push({ dish: hit.dish, restaurant: hit.restaurant, quantity: row.quantity });
  }
  return { restaurantId: cart.restaurantId, version: cart.version, lines };
}

export function buildCartView(state: CartState, user: UserContext): CartView {
  const restaurant = state.lines[0]?.restaurant ?? null;
  const items = state.lines.map<CartItemView>((line) => ({
    dish_id: line.dish.id,
    name: line.dish.name,
    quantity: line.quantity,
    unit_price: line.dish.price,
    line_total: line.dish.price * line.quantity,
    veg_type: line.dish.vegType,
    spice_level: line.dish.spiceLevel,
    allergens: effectiveAllergens(line.dish),
    prep_minutes: line.dish.prepMinutes,
  }));
  const subtotal = items.reduce((sum, item) => sum + item.line_total, 0);
  const deliveryFee = 0; // v1 has no fees or taxes, so "under ₹300" maps 1:1 to the cart total
  const total = subtotal + deliveryFee;
  const eta =
    restaurant && items.length > 0
      ? deliveryEta(Math.max(...items.map((i) => i.prep_minutes)), restaurant, user.profile)
      : null;

  const warnings: string[] = [];
  if (restaurant && !restaurant.isOpen) warnings.push(`${restaurant.name} is closed; this cart cannot be ordered.`);
  const constraints = effectiveConstraints(user);
  for (const line of state.lines) {
    for (const v of dishViolations(line.dish, line.restaurant, user, constraints)) {
      if (v.code === 'ALLERGEN_CONFLICT' || v.code === 'DIET_CONFLICT') warnings.push(`Remove ${line.dish.name}: ${v.message}`);
    }
  }
  if (total > user.profile.budget) {
    warnings.push(`Total ${formatInr(total)} is above the user's default budget of ${formatInr(user.profile.budget)}.`);
  }
  if (total > HIGH_VALUE_THRESHOLD_INR) {
    warnings.push(`Total ${formatInr(total)} is above ₹2,000: placing this order needs a second explicit confirmation.`);
  }

  return {
    restaurant: restaurant
      ? {
          restaurant_id: restaurant.id,
          name: restaurant.name,
          cuisine: restaurant.cuisine,
          is_open: restaurant.isOpen,
          accepting_orders: restaurant.isOpen && restaurant.city === user.profile.city,
        }
      : null,
    items,
    item_count: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotal,
    delivery_fee: deliveryFee,
    total,
    eta_minutes: eta?.etaMinutes ?? null,
    distance_km: eta?.distanceKm ?? null,
    budget: {
      default_budget: user.profile.budget,
      over_budget: total > user.profile.budget,
      high_value_threshold: HIGH_VALUE_THRESHOLD_INR,
      above_high_value_threshold: total > HIGH_VALUE_THRESHOLD_INR,
    },
    warnings,
    version: state.version,
  };
}

export async function getCartView(db: Db, user: UserContext): Promise<CartView> {
  const catalog = await getCatalog(db);
  return buildCartView(await readCartState(db, catalog, user.userId), user);
}

function assertQuantity(quantity: number, allowZero: boolean): void {
  const min = allowZero ? 0 : 1;
  if (!Number.isInteger(quantity) || quantity < min || quantity > MAX_QUANTITY_PER_ITEM) {
    throw new CommerceError('QUANTITY_LIMIT', `Quantity must be a whole number from ${min} to ${MAX_QUANTITY_PER_ITEM}.`, {
      hint: `For more than ${MAX_QUANTITY_PER_ITEM} of one dish, ask the user to split the order.`,
    });
  }
}

export interface AddToCartInput {
  dishId: string;
  quantity?: number;
  replaceCart?: boolean;
  diet?: string;
  avoidAllergens?: string[];
}

export async function addToCart(db: Db, user: UserContext, input: AddToCartInput): Promise<AddToCartResult> {
  const quantity = input.quantity ?? 1;
  assertQuantity(quantity, false);
  const catalog = await getCatalog(db);
  const { dish, restaurant } = await findDish(db, input.dishId);
  // Guardrails first: an unsafe dish never reaches the cart, whatever the caller says.
  assertDishAllowed(dish, restaurant, user, effectiveConstraints(user, input));

  return db.transaction(async (tx) => {
    await ensureCart(tx, user.userId);
    const state = await readCartState(tx, catalog, user.userId, { forUpdate: true });
    let replaced = false;
    if (state.lines.length > 0 && state.restaurantId !== restaurant.id) {
      const current = state.lines[0].restaurant;
      if (!input.replaceCart) {
        throw new CommerceError(
          'DIFFERENT_RESTAURANT',
          `The cart already has items from ${current.name}. A cart can only hold dishes from one restaurant.`,
          {
            hint: 'Ask the user whether to start a new cart; if yes, call add_to_cart again with replace_cart=true.',
            details: { cart_restaurant_id: current.id, cart_restaurant_name: current.name },
          },
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.userId, user.userId));
      replaced = true;
    }
    const lines = replaced ? [] : state.lines;
    const existing = lines.find((l) => l.dish.id === dish.id);
    const newQuantity = (existing?.quantity ?? 0) + quantity;
    assertQuantity(newQuantity, false);
    const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0) - (existing?.quantity ?? 0) + newQuantity;
    if (itemCount > MAX_ITEMS_PER_CART) {
      throw new CommerceError('QUANTITY_LIMIT', `A cart can hold at most ${MAX_ITEMS_PER_CART} items.`);
    }
    await tx
      .insert(cartItems)
      .values({ userId: user.userId, dishId: dish.id, quantity: newQuantity })
      .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity: newQuantity } });
    await tx
      .update(carts)
      .set({ restaurantId: restaurant.id, version: sql`${carts.version} + 1`, updatedAt: new Date() })
      .where(eq(carts.userId, user.userId));
    const after = await readCartState(tx, catalog, user.userId);
    return {
      cart: buildCartView(after, user),
      added: { dish_id: dish.id, name: dish.name, quantity_added: quantity, quantity_in_cart: newQuantity },
      replaced_previous_cart: replaced,
    };
  });
}

/** Sets a line's quantity. 0 removes the dish. */
export async function updateCartItem(
  db: Db,
  user: UserContext,
  input: { dishId: string; quantity: number },
): Promise<CartView> {
  assertQuantity(input.quantity, true);
  const catalog = await getCatalog(db);
  const { dish, restaurant } = await findDish(db, input.dishId);
  if (input.quantity > 0) assertDishAllowed(dish, restaurant, user, effectiveConstraints(user));

  return db.transaction(async (tx) => {
    await ensureCart(tx, user.userId);
    const state = await readCartState(tx, catalog, user.userId, { forUpdate: true });
    const existing = state.lines.find((l) => l.dish.id === dish.id);
    if (!existing) {
      throw new CommerceError('NOT_IN_CART', `${dish.name} is not in the cart.`, {
        hint: 'Use add_to_cart to add a new dish; view_cart lists what is in the cart.',
      });
    }
    const line = and(eq(cartItems.userId, user.userId), eq(cartItems.dishId, dish.id));
    if (input.quantity === 0) {
      await tx.delete(cartItems).where(line);
    } else {
      const itemCount = state.lines.reduce((sum, l) => sum + l.quantity, 0) - existing.quantity + input.quantity;
      if (itemCount > MAX_ITEMS_PER_CART) {
        throw new CommerceError('QUANTITY_LIMIT', `A cart can hold at most ${MAX_ITEMS_PER_CART} items.`);
      }
      await tx.update(cartItems).set({ quantity: input.quantity }).where(line);
    }
    const remaining = state.lines.length - (input.quantity === 0 ? 1 : 0);
    await tx
      .update(carts)
      .set({
        restaurantId: remaining > 0 ? state.restaurantId : null,
        version: sql`${carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(carts.userId, user.userId));
    return buildCartView(await readCartState(tx, catalog, user.userId), user);
  });
}

export async function clearCart(db: Db, user: UserContext): Promise<CartView> {
  const catalog = await getCatalog(db);
  return db.transaction(async (tx) => {
    await ensureCart(tx, user.userId);
    await tx.delete(cartItems).where(eq(cartItems.userId, user.userId));
    await tx
      .update(carts)
      .set({ restaurantId: null, version: sql`${carts.version} + 1`, updatedAt: new Date() })
      .where(eq(carts.userId, user.userId));
    return buildCartView(await readCartState(tx, catalog, user.userId), user);
  });
}
