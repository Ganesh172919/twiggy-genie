import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { addToCart } from '@/lib/commerce/cart';
import { getMenu, searchRestaurants } from '@/lib/commerce/catalog';
import { placeOrder, previewOrder } from '@/lib/commerce/checkout';
import { loadUserContext } from '@/lib/commerce/context';
import { orderSchedule, syncOrderStatus, trackOrder } from '@/lib/commerce/orders';
import { createUser, evalProfileToUser } from '@/lib/commerce/users';
import { getDb } from '@/lib/db/client';
import { orderEvents, orders } from '@/lib/db/schema';

async function user(profile: { diet: string; allergens?: string[]; city: string; budget?: number }) {
  const db = await getDb();
  const id = await createUser(db, evalProfileToUser(profile));
  return { db, user: await loadUserContext(db, id) };
}

describe('search_restaurants', () => {
  it('intent 1: spicy, veg, no peanuts, under ₹300, within 30 minutes in Bengaluru', async () => {
    const { db, user: u } = await user({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const result = await searchRestaurants(db, u, { minSpiceLevel: 3, maxPrice: 300, maxEtaMinutes: 30 });
    expect(result.results.length).toBeGreaterThan(0);
    for (const r of result.results) {
      expect(r.city).toBe('Bengaluru');
      expect(r.accepting_orders).toBe(true);
      for (const d of r.top_dishes) {
        expect(d.veg_type).toBe('veg');
        expect(d.allergens).not.toContain('peanut');
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.spice_level).toBeGreaterThanOrEqual(3);
        expect(d.eta_minutes).toBeLessThanOrEqual(30);
      }
    }
  });

  it('understands free-text queries like "something spicy under 300"', async () => {
    const { db, user: u } = await user({ diet: 'veg', city: 'Bengaluru' });
    const result = await searchRestaurants(db, u, { query: 'something spicy under 300' });
    expect(result.constraints_applied.min_spice_level).toBe(3);
    for (const r of result.results) for (const d of r.top_dishes) expect(d.spice_level).toBeGreaterThanOrEqual(3);
  });

  it('explains when every match is unsafe (Chinese food with a soy allergy)', async () => {
    const { db, user: u } = await user({ diet: 'veg', allergens: ['soy'], city: 'Pune' });
    const result = await searchRestaurants(db, u, { cuisine: 'Chinese' });
    expect(result.results).toHaveLength(0);
    expect(result.hidden_for_safety.allergen).toBeGreaterThan(0);
    expect(result.notes.join(' ')).toMatch(/soy/);
  });

  it('says so when the city has no restaurant of that cuisine (no Chinese in Hyderabad)', async () => {
    const { db, user: u } = await user({ diet: 'veg', allergens: ['soy'], city: 'Hyderabad' });
    const byParam = await searchRestaurants(db, u, { cuisine: 'Chinese' });
    expect(byParam.notes.join(' ')).toMatch(/no Chinese restaurants in Hyderabad/);
    const byQuery = await searchRestaurants(db, u, { query: 'chinese food' });
    expect(byQuery.notes.join(' ')).toMatch(/no Chinese restaurants in Hyderabad/);
  });

  it('flags a restaurant name that does not exist in the user city ("Spice House 7")', async () => {
    const { db, user: u } = await user({ diet: 'nonveg', allergens: ['peanut'], city: 'Bengaluru' });
    const result = await searchRestaurants(db, u, { query: 'Spice House 7' });
    expect(result.notes.join(' ')).toMatch(/No restaurant named "Spice House 7"/);
    expect(result.results.every((r) => r.match === 'partial_name')).toBe(true);
  });

  it('finds an exact restaurant name even with the number, and keeps closed ones out of generic searches', async () => {
    const { db, user: u } = await user({ diet: 'nonveg', city: 'Bengaluru' });
    const exact = await searchRestaurants(db, u, { query: 'order from Dosa Junction 7' });
    expect(exact.results.map((r) => r.restaurant_id)).toEqual(['R007']);
    const generic = await searchRestaurants(db, u, { query: 'pani puri', limit: 20 });
    expect(generic.results.map((r) => r.restaurant_id)).not.toContain('R013'); // closed
    const closed = await searchRestaurants(db, u, { query: 'Spice Junction 13' });
    expect(closed.results[0]?.restaurant_id).toBe('R013');
    expect(closed.results[0]?.accepting_orders).toBe(false);
  });

  it('reads quantities as quantities and admits when the exact dish is not available (no biryani in Pune)', async () => {
    const { db, user: u } = await user({ diet: 'veg', city: 'Pune' });
    const result = await searchRestaurants(db, u, { query: 'order 10 paneer biryanis for the office' });
    expect(result.constraints_applied.query).toBe('order 10 paneer biryanis for the office');
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results.every((r) => r.city === 'Pune' && r.match === 'dish_or_cuisine')).toBe(true);
    expect(result.results[0].top_dishes[0].name).toMatch(/Paneer/);
    expect(result.notes.join(' ')).toMatch(/no Biryani restaurants in Pune/);
    expect(result.notes.join(' ')).toMatch(/Nothing safe matches "paneer biryani" exactly/);

    const { db: db2, user: hyd } = await user({ diet: 'veg', city: 'Hyderabad' });
    const found = await searchRestaurants(db2, hyd, { query: 'paneer biryani' });
    expect(found.results[0].top_dishes[0].name).toMatch(/Paneer Biryani/);
    expect(found.notes.join(' ')).not.toMatch(/Nothing safe matches/);
  });
});

describe('get_menu', () => {
  it('marks recommended dishes and hides unsafe ones', async () => {
    const { db, user: u } = await user({ diet: 'veg', allergens: ['dairy'], city: 'Bengaluru' });
    const menu = await getMenu(db, u, 'R007');
    expect(menu.dishes.filter((d) => d.recommended)).toHaveLength(3);
    expect(menu.dishes.every((d) => !d.allergens.includes('dairy') && d.veg_type === 'veg')).toBe(true);
    const all = await getMenu(db, u, 'R007', { includeIncompatible: true });
    expect(all.dishes.some((d) => !d.compatible && d.blocked_reasons?.length)).toBe(true);
  });
});

describe('order simulator', () => {
  it('moves PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED on its schedule', async () => {
    const { db, user: u } = await user({ diet: 'veg', city: 'Bengaluru' });
    await addToCart(db, u, { dishId: 'D0013' });
    const preview = await previewOrder(db, u);
    const placed = await placeOrder(db, u, { confirmationId: preview.confirmation_id, channel: 'api' });
    expect(placed.status).toBe('placed');
    const orderId = placed.order!.order_id;

    const [row] = await db.select().from(orders).where(eq(orders.id, orderId));
    const schedule = orderSchedule(row);
    expect(schedule.map((s) => s.status)).toEqual(['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']);
    const deliveredAt = schedule[4].at.getTime() - row.placedAt.getTime();
    expect(deliveredAt).toBe(((row.prepMinutes + row.travelMinutes) * 60_000) / row.simSpeed);

    const midway = await syncOrderStatus(db, row, new Date(schedule[2].at.getTime() + 1));
    expect(midway.status).toBe('PREPARING');
    const done = await syncOrderStatus(db, midway, new Date(schedule[4].at.getTime() + 1));
    expect(done.status).toBe('DELIVERED');
    const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, orderId));
    expect(events.map((e) => e.status).sort()).toEqual(['ACCEPTED', 'DELIVERED', 'OUT_FOR_DELIVERY', 'PLACED', 'PREPARING']);

    const view = await trackOrder(db, u, orderId);
    expect(view.status).toBe('DELIVERED');
    expect(view.can_cancel).toBe(false);
    expect(view.timeline.every((t) => t.reached)).toBe(true);
  });
});
