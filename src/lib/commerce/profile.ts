import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { normalizeAllergens } from '../domain/allergens';
import { CITIES, HIGH_VALUE_THRESHOLD_INR, type City } from '../domain/constants';
import { dietLabel, normalizeDiet } from '../domain/diet';
import { findLocality, normalizeCity } from '../domain/geo';
import { cleanLabel } from '../domain/sanitize';
import type { Db } from '../db/client';
import { orderItems, orders, profiles, users } from '../db/schema';
import { getCatalog } from './catalog';
import { deliveryAddress, loadUserContext, type UserContext } from './context';
import { CommerceError } from './errors';
import type { ProfileView, UsualOrder } from './views';

export function profileView(user: UserContext): ProfileView {
  return {
    user_id: user.userId,
    name: user.name,
    email: user.email,
    account_type: user.kind,
    diet: user.profile.diet,
    diet_label: dietLabel(user.profile.diet),
    allergens: user.profile.allergens,
    city: user.profile.city,
    locality: user.profile.locality,
    address_line: user.profile.addressLine,
    delivery_address: deliveryAddress(user.profile),
    default_budget: user.profile.budget,
    high_value_threshold: HIGH_VALUE_THRESHOLD_INR,
  };
}

export const ProfilePatch = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    diet: z.string().optional(),
    allergens: z.array(z.string().max(40)).max(20).optional(),
    city: z.string().optional(),
    locality: z.string().max(60).optional(),
    address_line: z.string().trim().min(3).max(160).optional(),
    budget: z.number().int().min(50).max(100000).optional(),
  })
  .strict();

export async function updateProfile(db: Db, userId: string, input: unknown): Promise<UserContext> {
  const patch = ProfilePatch.parse(input);
  const current = await loadUserContext(db, userId);
  const diet = patch.diet !== undefined ? normalizeDiet(patch.diet) : current.profile.diet;
  if (!diet) throw new CommerceError('VALIDATION_ERROR', 'diet must be one of veg, eggetarian, jain, nonveg.');
  const city: City | null = patch.city !== undefined ? normalizeCity(patch.city) : current.profile.city;
  if (!city) throw new CommerceError('VALIDATION_ERROR', `city must be one of ${CITIES.join(', ')}.`);
  const locality = findLocality(city, patch.locality ?? (city === current.profile.city ? current.profile.locality : undefined));

  await db.transaction(async (tx) => {
    if (patch.name) await tx.update(users).set({ name: cleanLabel(patch.name, 60) }).where(eq(users.id, userId));
    await tx
      .update(profiles)
      .set({
        diet,
        allergens: patch.allergens !== undefined ? normalizeAllergens(patch.allergens) : current.profile.allergens,
        city,
        locality: locality.name,
        lat: locality.lat,
        lng: locality.lng,
        addressLine: patch.address_line !== undefined ? cleanLabel(patch.address_line, 160) : current.profile.addressLine,
        budget: patch.budget ?? current.profile.budget,
        updatedAt: new Date(),
      })
      .where(eq(profiles.userId, userId));
  });
  return loadUserContext(db, userId);
}

/** Preference memory (G2): the dishes this user orders most, from their own past orders. */
export async function getUsuals(db: Db, userId: string, limit = 3): Promise<UsualOrder[]> {
  const rows = await db
    .select({
      dishId: orderItems.dishId,
      name: orderItems.name,
      restaurantId: orders.restaurantId,
      times: sql<number>`count(*)::int`,
      last: sql<Date>`max(${orders.placedAt})`,
    })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.userId, userId), ne(orders.status, 'CANCELLED')))
    .groupBy(orderItems.dishId, orderItems.name, orders.restaurantId)
    .orderBy(desc(sql`count(*)`), desc(sql`max(${orders.placedAt})`))
    .limit(limit);
  const catalog = await getCatalog(db);
  return rows.map((r) => ({
    dish_id: r.dishId,
    name: r.name,
    restaurant_id: r.restaurantId,
    restaurant_name: catalog.restaurants.get(r.restaurantId)?.row.name ?? r.restaurantId,
    times_ordered: r.times,
    last_ordered_at: new Date(r.last).toISOString(),
  }));
}
