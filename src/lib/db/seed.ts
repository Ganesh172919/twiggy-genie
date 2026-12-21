import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { cleanLabel, sanitizeUntrustedText } from '../domain/sanitize';
import type { Db } from './client';
import { dishes, restaurants } from './schema';

const RestaurantSeed = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number().int(),
});

const DishSeed = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number(),
});

export function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), 'data');
}

async function readJson(file: string): Promise<unknown> {
  // Seeding runs from the CLI (npm run db:setup) or for local PGlite, never inside a deployed
  // function, so the bundler should not trace the dataset into the server output.
  const fullPath = path.join(/* turbopackIgnore: true */ dataDir(), file);
  return JSON.parse(await readFile(/* turbopackIgnore: true */ fullPath, 'utf8'));
}

function chunk<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export interface SeedResult {
  restaurants: number;
  dishes: number;
  flaggedDescriptions: Array<{ id: string; flags: string[] }>;
  skipped: boolean;
}

/**
 * Loads restaurants.json and dishes.json. Idempotent: rows are upserted by their dataset id,
 * so re-running it refreshes sanitised descriptions without touching carts or orders.
 */
export async function seedCatalog(db: Db, options: { onlyIfEmpty?: boolean } = {}): Promise<SeedResult> {
  if (options.onlyIfEmpty) {
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(dishes);
    if (count > 0) return { restaurants: 0, dishes: count, flaggedDescriptions: [], skipped: true };
  }

  const restaurantRows = z.array(RestaurantSeed).parse(await readJson('restaurants.json'));
  const dishRows = z.array(DishSeed).parse(await readJson('dishes.json'));

  const flaggedDescriptions: SeedResult['flaggedDescriptions'] = [];
  const restaurantValues = restaurantRows.map((r) => {
    const safe = sanitizeUntrustedText(r.description, `${r.cuisine} restaurant in ${r.city}.`);
    if (safe.flags.length > 0) flaggedDescriptions.push({ id: r.id, flags: safe.flags });
    return {
      id: r.id,
      name: cleanLabel(r.name),
      city: r.city,
      cuisine: r.cuisine,
      description: safe.text,
      descriptionRaw: r.description,
      contentFlags: safe.flags,
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      openHours: r.open_hours,
      isOpen: r.is_open,
      priceBand: r.price_band,
    };
  });

  for (const rows of chunk(restaurantValues, 200)) {
    await db
      .insert(restaurants)
      .values(rows)
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          descriptionRaw: sql`excluded.description_raw`,
          contentFlags: sql`excluded.content_flags`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
        },
      });
  }

  const dishValues = dishRows.map((d) => ({
    id: d.id,
    restaurantId: d.restaurant_id,
    name: cleanLabel(d.name),
    vegType: d.veg_type,
    jainFriendly: d.jain_friendly,
    spiceLevel: d.spice_level,
    allergens: [...new Set(d.allergens.map((a) => a.trim().toLowerCase()))].sort(),
    price: d.price,
    prepMinutes: d.prep_minutes,
    rating: d.rating,
  }));

  for (const rows of chunk(dishValues, 500)) {
    await db
      .insert(dishes)
      .values(rows)
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          price: sql`excluded.price`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
        },
      });
  }

  return {
    restaurants: restaurantValues.length,
    dishes: dishValues.length,
    flaggedDescriptions,
    skipped: false,
  };
}

/** Reads the 40 sample intents shipped with the dataset (used by the eval script). */
export async function loadIntents(): Promise<unknown> {
  return readJson('intents.json');
}
