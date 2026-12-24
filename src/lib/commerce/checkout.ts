import { and, eq, isNull, sql } from 'drizzle-orm';
import { HIGH_VALUE_THRESHOLD_INR, type OrderChannel } from '../domain/constants';
import { formatInr, formatIstTime } from '../domain/format';
import { deliveryEta } from '../domain/geo';
import { newAckCode, newConfirmationId, newOrderId, sha256Hex } from '../ids';
import { env } from '../env';
import type { Db } from '../db/client';
import { cartItems, carts, orderConfirmations, orderEvents, orderItems, orders } from '../db/schema';
import { buildCartView, readCartState, type CartState } from './cart';
import { getCatalog } from './catalog';
import { deliveryAddress, type UserContext } from './context';
import { CommerceError } from './errors';
import { assertDishAllowed, effectiveConstraints } from './guardrails';
import { getOrderView } from './orders';
import type { PlaceOrderResult, PreviewView } from './views';

/**
 * Why the confirmation lives in code: an LLM can be talked into "placing the order now"
 * (see the injected restaurant descriptions). place_order therefore needs a confirmation id
 * that only preview_order can mint. It is random (120 bits), bound to one user, expires,
 * is single-use, and is tied to a fingerprint of the exact cart and address the user saw.
 * Orders above ₹2,000 need a second explicit confirmation on top of that.
 */

/** Hash of everything the user agreed to: restaurant, items, quantities, prices, address. */
export function cartFingerprint(state: CartState, user: UserContext): string {
  const p = user.profile;
  return sha256Hex(
    JSON.stringify({
      restaurant: state.restaurantId,
      version: state.version,
      items: state.lines.map((l) => [l.dish.id, l.quantity, l.dish.price]).sort(),
      address: [p.addressLine, p.locality, p.city, p.lat, p.lng],
    }),
  );
}

export async function previewOrder(
  db: Db,
  user: UserContext,
  options: { maxTotalInr?: number } = {},
): Promise<PreviewView> {
  const catalog = await getCatalog(db);
  const state = await readCartState(db, catalog, user.userId);
  if (state.lines.length === 0) {
    throw new CommerceError('CART_EMPTY', 'The cart is empty.', { hint: 'Add dishes with add_to_cart first.' });
  }
  // Re-check every line: the profile or the restaurant's status may have changed since it was added.
  const constraints = effectiveConstraints(user);
  for (const line of state.lines) assertDishAllowed(line.dish, line.restaurant, user, constraints);

  const cart = buildCartView(state, user);
  if (options.maxTotalInr !== undefined && cart.total > options.maxTotalInr) {
    throw new CommerceError(
      'VALIDATION_ERROR',
      `The cart total ${formatInr(cart.total)} is above the user's limit of ${formatInr(options.maxTotalInr)}.`,
      {
        hint: 'Remove or swap items (update_cart_item) until the total fits, then preview again.',
        details: { total: cart.total, max_total_inr: options.maxTotalInr },
        status: 422,
      },
    );
  }

  const restaurant = state.lines[0].restaurant;
  const eta = deliveryEta(Math.max(...state.lines.map((l) => l.dish.prepMinutes)), restaurant, user.profile);
  const reasons: string[] = [];
  if (cart.total > HIGH_VALUE_THRESHOLD_INR) {
    reasons.push(`The total ${formatInr(cart.total)} is above ₹2,000.`);
  }
  const now = new Date();
  const ttl = env.confirmationTtlSeconds();
  const expiresAt = new Date(now.getTime() + ttl * 1000);
  const id = newConfirmationId();
  const address = deliveryAddress(user.profile);
  const items = cart.items.map((i) => ({
    dish_id: i.dish_id,
    name: i.name,
    quantity: i.quantity,
    unit_price: i.unit_price,
    line_total: i.line_total,
  }));

  await db.transaction(async (tx) => {
    // Only the newest preview is valid: an older id can never place a stale cart.
    await tx
      .update(orderConfirmations)
      .set({ supersededAt: now })
      .where(
        and(
          eq(orderConfirmations.userId, user.userId),
          isNull(orderConfirmations.usedAt),
          isNull(orderConfirmations.supersededAt),
        ),
      );
    await tx.insert(orderConfirmations).values({
      id,
      userId: user.userId,
      restaurantId: restaurant.id,
      fingerprint: cartFingerprint(state, user),
      snapshot: {
        restaurantName: restaurant.name,
        items: items.map((i) => ({ dishId: i.dish_id, name: i.name, price: i.unit_price, quantity: i.quantity })),
        subtotal: cart.subtotal,
        etaMinutes: eta.etaMinutes,
        distanceKm: eta.distanceKm,
        deliveryAddress: address,
      },
      total: cart.total,
      needsReconfirmation: reasons.length > 0,
      reconfirmReasons: reasons,
      expiresAt,
      createdAt: now,
    });
  });

  const budgetNote = cart.budget.over_budget
    ? ` The total is above the user's default budget of ${formatInr(user.profile.budget)}: say so when asking.`
    : '';
  return {
    confirmation_id: id,
    expires_at: expiresAt.toISOString(),
    expires_in_seconds: ttl,
    restaurant: { restaurant_id: restaurant.id, name: restaurant.name },
    items,
    item_count: cart.item_count,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    total: cart.total,
    eta_minutes: eta.etaMinutes,
    estimated_arrival_ist: formatIstTime(new Date(now.getTime() + eta.etaMinutes * 60_000)),
    delivery_address: address,
    payment: 'Pay on delivery (simulated)',
    over_budget: cart.budget.over_budget,
    default_budget: user.profile.budget,
    needs_reconfirmation: reasons.length > 0,
    reconfirm_reasons: reasons,
    warnings: cart.warnings,
    next_step:
      reasons.length > 0
        ? `Show this preview and the total ${formatInr(cart.total)} to the user. It is above ₹2,000, so it needs two explicit confirmations: after the first "yes", place_order returns an ack code instead of placing the order; ask the user again and only then call place_order with the ack code.${budgetNote}`
        : `Show this preview to the user (items, total, ETA, address) and ask them to confirm. Call place_order with this confirmation_id only after they explicitly say yes. It expires in ${Math.round(ttl / 60)} minutes and any cart change invalidates it.${budgetNote}`,
  };
}

export async function placeOrder(
  db: Db,
  user: UserContext,
  input: { confirmationId: string; highValueAckCode?: string; channel: OrderChannel },
): Promise<PlaceOrderResult> {
  const catalog = await getCatalog(db);
  const confirmationId = input.confirmationId.trim();

  const outcome = await db.transaction(async (tx) => {
    const now = new Date();
    const [conf] = await tx
      .select()
      .from(orderConfirmations)
      .where(and(eq(orderConfirmations.id, confirmationId), eq(orderConfirmations.userId, user.userId)))
      .for('update');
    if (!conf) {
      throw new CommerceError('CONFIRMATION_NOT_FOUND', 'That confirmation id does not exist for this user.', {
        hint: 'Confirmation ids only come from preview_order. Call preview_order, show the preview, and wait for the user to say yes.',
      });
    }
    if (conf.usedAt) {
      throw new CommerceError('CONFIRMATION_ALREADY_USED', 'This confirmation was already used to place an order.', {
        hint: 'Do not place it again. Use track_order to follow the existing order.',
        details: { order_id: conf.orderId },
      });
    }
    if (conf.supersededAt) {
      throw new CommerceError('CONFIRMATION_SUPERSEDED', 'A newer preview replaced this confirmation.', {
        hint: 'Use the confirmation_id from the latest preview_order call.',
      });
    }
    if (conf.expiresAt.getTime() <= now.getTime()) {
      throw new CommerceError('CONFIRMATION_EXPIRED', 'This confirmation has expired.', {
        hint: 'Call preview_order again and ask the user to confirm the fresh preview.',
      });
    }

    const state = await readCartState(tx, catalog, user.userId, { forUpdate: true });
    if (state.lines.length === 0) {
      throw new CommerceError('CART_EMPTY', 'The cart is empty.', { hint: 'Add dishes and preview again.' });
    }
    if (cartFingerprint(state, user) !== conf.fingerprint) {
      throw new CommerceError('CART_CHANGED_SINCE_PREVIEW', 'The cart or address changed after the preview was shown.', {
        hint: 'Call preview_order again and get a fresh confirmation from the user.',
      });
    }
    const constraints = effectiveConstraints(user);
    for (const line of state.lines) assertDishAllowed(line.dish, line.restaurant, user, constraints);

    if (conf.needsReconfirmation) {
      if (!input.highValueAckCode) {
        const ackCode = conf.ackCode ?? newAckCode();
        if (!conf.ackCode) {
          await tx
            .update(orderConfirmations)
            .set({ ackCode, ackIssuedAt: now })
            .where(eq(orderConfirmations.id, conf.id));
        }
        return {
          status: 'reconfirmation_required' as const,
          order_placed: false as const,
          confirmation_id: conf.id,
          high_value_ack_code: ackCode,
          total: conf.total,
          reasons: conf.reconfirmReasons,
          message: `Order NOT placed. ${conf.reconfirmReasons.join(' ')} Ask the user to confirm ${formatInr(conf.total)} once more in a new message. Only after they say yes again, call place_order with this confirmation_id and high_value_ack_code.`,
        };
      }
      if (input.highValueAckCode.trim() !== conf.ackCode) {
        throw new CommerceError('INVALID_ACK_CODE', 'The high-value acknowledgement code is wrong for this confirmation.', {
          hint: 'Call place_order without high_value_ack_code to get a code, then re-confirm with the user.',
        });
      }
    }

    const cart = buildCartView(state, user);
    const restaurant = state.lines[0].restaurant;
    const prep = Math.max(...state.lines.map((l) => l.dish.prepMinutes));
    const eta = deliveryEta(prep, restaurant, user.profile);
    const orderId = newOrderId();

    await tx.insert(orders).values({
      id: orderId,
      userId: user.userId,
      restaurantId: restaurant.id,
      confirmationId: conf.id,
      status: 'PLACED',
      channel: input.channel,
      itemCount: cart.item_count,
      subtotal: cart.subtotal,
      total: cart.total,
      deliveryAddress: deliveryAddress(user.profile),
      deliveryCity: user.profile.city,
      deliveryLat: user.profile.lat,
      deliveryLng: user.profile.lng,
      distanceKm: eta.distanceKm,
      prepMinutes: prep,
      travelMinutes: eta.travelMinutes,
      etaMinutes: eta.etaMinutes,
      simSpeed: env.simSpeed(),
      placedAt: now,
      statusUpdatedAt: now,
    });
    await tx.insert(orderItems).values(
      state.lines.map((l) => ({
        orderId,
        dishId: l.dish.id,
        name: l.dish.name,
        price: l.dish.price,
        quantity: l.quantity,
        vegType: l.dish.vegType,
        allergens: l.dish.allergens,
      })),
    );
    await tx.insert(orderEvents).values({ orderId, status: 'PLACED', at: now, note: `placed via ${input.channel}` });
    const consumed = await tx
      .update(orderConfirmations)
      .set({ usedAt: now, orderId })
      .where(and(eq(orderConfirmations.id, conf.id), isNull(orderConfirmations.usedAt)))
      .returning({ id: orderConfirmations.id });
    if (consumed.length !== 1) {
      throw new CommerceError('CONFIRMATION_ALREADY_USED', 'This confirmation was already used.');
    }
    await tx.delete(cartItems).where(eq(cartItems.userId, user.userId));
    await tx
      .update(carts)
      .set({ restaurantId: null, version: sql`${carts.version} + 1`, updatedAt: now })
      .where(eq(carts.userId, user.userId));
    return { status: 'placed' as const, orderId };
  });

  if (outcome.status === 'reconfirmation_required') return outcome;
  const order = await getOrderView(db, user, outcome.orderId);
  return {
    status: 'placed',
    order_placed: true,
    order,
    message: `Order ${order.order_id} placed with ${order.restaurant.name}: ${formatInr(order.total)}, arriving in about ${order.eta_minutes} minutes.`,
  };
}
