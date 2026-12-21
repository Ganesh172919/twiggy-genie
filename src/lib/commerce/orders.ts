import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import type { OrderStatus } from '../domain/constants';
import type { Db, DbOrTx } from '../db/client';
import { orderEvents, orderItems, orders, type OrderEventRow, type OrderItemRow, type OrderRow } from '../db/schema';
import { getCatalog } from './catalog';
import type { UserContext } from './context';
import { CommerceError } from './errors';
import type { OrderView } from './views';

export type { OrderView };

/**
 * Order-status simulator.
 *
 * Each order carries its own timeline, computed from when it was placed, its prep time and
 * its travel time. The status is advanced lazily whenever the order is read (track_order,
 * the SSE stream, the orders list). That works on serverless hosts, where no background
 * process survives between requests, and it is deterministic, which makes it easy to test.
 *
 * Timeline in simulated minutes: ACCEPTED at 1, PREPARING at 2, OUT_FOR_DELIVERY when the
 * slowest dish is ready, DELIVERED after the travel time. ORDER_SIM_SPEED compresses it for demos.
 */

export const ORDER_FLOW: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
const CANCELLABLE: OrderStatus[] = ['PLACED', 'ACCEPTED', 'PREPARING'];

export const STATUS_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Order placed',
  ACCEPTED: 'Restaurant accepted',
  PREPARING: 'Being prepared',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

type Schedulable = Pick<OrderRow, 'placedAt' | 'prepMinutes' | 'travelMinutes' | 'simSpeed'>;

export function orderSchedule(order: Schedulable): Array<{ status: OrderStatus; at: Date }> {
  const msPerMinute = 60_000 / order.simSpeed;
  const ready = Math.max(3, order.prepMinutes);
  const offsets: Record<string, number> = {
    PLACED: 0,
    ACCEPTED: 1,
    PREPARING: 2,
    OUT_FOR_DELIVERY: ready,
    DELIVERED: ready + order.travelMinutes,
  };
  return ORDER_FLOW.map((status) => ({
    status,
    at: new Date(order.placedAt.getTime() + offsets[status] * msPerMinute),
  }));
}

/** The status the simulator says the order should have at `now`. */
export function expectedStatus(order: Schedulable & Pick<OrderRow, 'status'>, now: Date): OrderStatus {
  if (order.status === 'CANCELLED') return 'CANCELLED';
  let status: OrderStatus = 'PLACED';
  for (const stage of orderSchedule(order)) if (stage.at.getTime() <= now.getTime()) status = stage.status;
  return status;
}

/** Moves the order forward to where the simulator says it should be, recording an event per stage. */
export async function syncOrderStatus(db: DbOrTx, order: OrderRow, now = new Date()): Promise<OrderRow> {
  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return order;
  const schedule = orderSchedule(order);
  const currentIndex = ORDER_FLOW.indexOf(order.status);
  const target = expectedStatus(order, now);
  const targetIndex = ORDER_FLOW.indexOf(target);
  if (targetIndex <= currentIndex) return order;

  const stage = schedule[targetIndex];
  const updated = await db
    .update(orders)
    .set({
      status: target,
      statusUpdatedAt: stage.at,
      deliveredAt: target === 'DELIVERED' ? stage.at : null,
    })
    // Conditional update: if a concurrent request already advanced the order, we do nothing.
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
    .returning();
  if (updated.length === 0) {
    const [fresh] = await db.select().from(orders).where(eq(orders.id, order.id));
    return fresh ?? order;
  }
  await db.insert(orderEvents).values(
    schedule.slice(currentIndex + 1, targetIndex + 1).map((s) => ({
      orderId: order.id,
      status: s.status,
      at: s.at,
      note: 'simulator',
    })),
  );
  return updated[0];
}

export function buildOrderView(
  order: OrderRow,
  items: OrderItemRow[],
  events: OrderEventRow[],
  restaurantName: string,
  now = new Date(),
): OrderView {
  const schedule = orderSchedule(order);
  const eventAt = new Map(events.map((e) => [e.status, e.at]));
  const reachedIndex = ORDER_FLOW.indexOf(order.status);
  const timeline = schedule.map((stage, index) => ({
    status: stage.status,
    label: STATUS_LABELS[stage.status],
    at: (eventAt.get(stage.status) ?? stage.at).toISOString(),
    reached: order.status !== 'CANCELLED' ? index <= reachedIndex : eventAt.has(stage.status),
  }));
  if (order.status === 'CANCELLED') {
    timeline.push({
      status: 'CANCELLED',
      label: STATUS_LABELS.CANCELLED,
      at: (order.cancelledAt ?? order.statusUpdatedAt).toISOString(),
      reached: true,
    });
  }
  const deliveredAt = schedule[schedule.length - 1].at;
  const active = order.status !== 'DELIVERED' && order.status !== 'CANCELLED';
  return {
    order_id: order.id,
    status: order.status,
    status_label: STATUS_LABELS[order.status],
    channel: order.channel,
    restaurant: { restaurant_id: order.restaurantId, name: restaurantName },
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unit_price: i.price,
      line_total: i.price * i.quantity,
    })),
    item_count: order.itemCount,
    total: order.total,
    delivery_address: order.deliveryAddress,
    placed_at: order.placedAt.toISOString(),
    eta_minutes: order.etaMinutes,
    expected_delivery_at: deliveredAt.toISOString(),
    minutes_remaining: active ? Math.max(0, Math.ceil((deliveredAt.getTime() - now.getTime()) / 60_000)) : null,
    timeline,
    can_cancel: CANCELLABLE.includes(order.status),
    delivered_at: order.deliveredAt?.toISOString() ?? null,
    cancelled_at: order.cancelledAt?.toISOString() ?? null,
    cancel_reason: order.cancelReason,
    simulation: {
      speed: order.simSpeed,
      note:
        order.simSpeed === 1
          ? 'Simulated in real time.'
          : `Demo simulator runs ${order.simSpeed}x faster than real time.`,
    },
  };
}

async function loadOrderView(db: Db, order: OrderRow): Promise<OrderView> {
  const [items, events, catalog] = await Promise.all([
    db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
    db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(asc(orderEvents.at)),
    getCatalog(db),
  ]);
  return buildOrderView(order, items, events, catalog.restaurants.get(order.restaurantId)?.row.name ?? order.restaurantId);
}

async function findOrderForUser(db: DbOrTx, user: UserContext, orderId?: string): Promise<OrderRow> {
  if (orderId) {
    const [order] = await db
      .select()
      .from(orders)
      // Scoped by user: another user's order id behaves exactly like a missing one.
      .where(and(eq(orders.id, orderId.trim().toUpperCase()), eq(orders.userId, user.userId)));
    if (!order) {
      throw new CommerceError('ORDER_NOT_FOUND', `No order ${orderId} for this user.`, {
        hint: 'Call track_order without an order_id to get the most recent order.',
      });
    }
    return order;
  }
  const [latest] = await db.select().from(orders).where(eq(orders.userId, user.userId)).orderBy(desc(orders.placedAt)).limit(1);
  if (!latest) throw new CommerceError('ORDER_NOT_FOUND', 'This user has not placed any orders yet.');
  return latest;
}

export async function trackOrder(db: Db, user: UserContext, orderId?: string): Promise<OrderView> {
  const order = await syncOrderStatus(db, await findOrderForUser(db, user, orderId));
  return loadOrderView(db, order);
}

export async function listOrders(db: Db, user: UserContext, limit = 10): Promise<OrderView[]> {
  const rows = await db
    .select()
    .from(orders)
    .where(eq(orders.userId, user.userId))
    .orderBy(desc(orders.placedAt))
    .limit(Math.min(Math.max(limit, 1), 50));
  const synced = await Promise.all(rows.map((row) => syncOrderStatus(db, row)));
  if (synced.length === 0) return [];
  const ids = synced.map((o) => o.id);
  const [items, events, catalog] = await Promise.all([
    db.select().from(orderItems).where(inArray(orderItems.orderId, ids)),
    db.select().from(orderEvents).where(inArray(orderEvents.orderId, ids)).orderBy(asc(orderEvents.at)),
    getCatalog(db),
  ]);
  return synced.map((order) =>
    buildOrderView(
      order,
      items.filter((i) => i.orderId === order.id),
      events.filter((e) => e.orderId === order.id),
      catalog.restaurants.get(order.restaurantId)?.row.name ?? order.restaurantId,
    ),
  );
}

export async function cancelOrder(db: Db, user: UserContext, orderId: string, reason?: string): Promise<OrderView> {
  const cancelled = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId.trim().toUpperCase()), eq(orders.userId, user.userId)))
      .for('update');
    if (!locked) throw new CommerceError('ORDER_NOT_FOUND', `No order ${orderId} for this user.`);
    const order = await syncOrderStatus(tx, locked);
    if (!CANCELLABLE.includes(order.status)) {
      throw new CommerceError(
        'ORDER_NOT_CANCELLABLE',
        `Order ${order.id} is ${STATUS_LABELS[order.status].toLowerCase()} and can no longer be cancelled.`,
        { hint: 'Orders can be cancelled until they are out for delivery.', details: { status: order.status } },
      );
    }
    const now = new Date();
    const note = reason?.trim().slice(0, 200) || 'Cancelled by user';
    const [row] = await tx
      .update(orders)
      .set({ status: 'CANCELLED', statusUpdatedAt: now, cancelledAt: now, cancelReason: note })
      .where(eq(orders.id, order.id))
      .returning();
    await tx.insert(orderEvents).values({ orderId: order.id, status: 'CANCELLED', at: now, note });
    return row;
  });
  return loadOrderView(db, cancelled);
}

/** Loads a single order view by id (used right after placing). */
export async function getOrderView(db: Db, user: UserContext, orderId: string): Promise<OrderView> {
  return loadOrderView(db, await findOrderForUser(db, user, orderId));
}
