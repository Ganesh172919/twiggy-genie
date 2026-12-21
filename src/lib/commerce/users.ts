import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { normalizeAllergens } from '../domain/allergens';
import { CITIES, DEFAULT_BUDGET_INR, DEFAULT_CITY, type City, type Diet } from '../domain/constants';
import { normalizeDiet } from '../domain/diet';
import { findLocality, normalizeCity } from '../domain/geo';
import { cleanLabel } from '../domain/sanitize';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Db } from '../db/client';
import { carts, profiles, users } from '../db/schema';
import { CommerceError } from './errors';

export interface NewUserInput {
  name: string;
  kind: 'registered' | 'demo' | 'eval';
  email?: string;
  password?: string;
  diet: Diet;
  allergens: string[];
  city: City;
  locality?: string;
  addressLine?: string;
  budget?: number;
}

export async function createUser(db: Db, input: NewUserInput): Promise<string> {
  const email = input.email?.trim().toLowerCase() || null;
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  const locality = findLocality(input.city, input.locality);
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email, passwordHash, name: cleanLabel(input.name, 60) || 'Twiggy user', kind: input.kind })
        .returning({ id: users.id });
      await tx.insert(profiles).values({
        userId: user.id,
        diet: input.diet,
        allergens: normalizeAllergens(input.allergens),
        city: input.city,
        locality: locality.name,
        addressLine: cleanLabel(input.addressLine ?? `${input.kind === 'eval' ? 'Eval' : 'Demo'} address`, 160),
        lat: locality.lat,
        lng: locality.lng,
        budget: input.budget ?? DEFAULT_BUDGET_INR,
      });
      await tx.insert(carts).values({ userId: user.id });
      return user.id;
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new CommerceError('EMAIL_TAKEN', 'An account with this email already exists.');
    throw error;
  }
}

function isUniqueViolation(error: unknown): boolean {
  const e = error as { code?: string; cause?: { code?: string } };
  return e?.code === '23505' || e?.cause?.code === '23505';
}

export async function authenticate(db: Db, email: string, password: string): Promise<string> {
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.email, email.trim().toLowerCase()))
    .limit(1);
  // Verify against a dummy hash when the user does not exist, so timing does not reveal accounts.
  const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new CommerceError('INVALID_CREDENTIALS', 'Wrong email or password.');
  return user.id;
}

const DUMMY_HASH =
  'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

// ---------------------------------------------------------------------------
// Input schemas shared by the REST routes
// ---------------------------------------------------------------------------

const dietField = z
  .string()
  .transform((v, ctx) => {
    const diet = normalizeDiet(v);
    if (!diet) ctx.addIssue({ code: 'custom', message: 'diet must be veg, eggetarian, jain or nonveg' });
    return diet as Diet;
  });

const cityField = z.string().transform((v, ctx) => {
  const city = normalizeCity(v);
  if (!city) ctx.addIssue({ code: 'custom', message: `city must be one of ${CITIES.join(', ')}` });
  return city as City;
});

export const SignupInput = z.object({
  name: z.string().trim().min(1).max(60),
  email: z.email().max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  diet: dietField,
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: cityField,
  locality: z.string().max(60).optional(),
  address_line: z.string().trim().min(3).max(160),
  budget: z.number().int().min(50).max(100000).default(DEFAULT_BUDGET_INR),
});

export const LoginInput = z.object({
  email: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(200),
});

/** Contract for POST /api/eval/token. Lenient on purpose: unknown values fall back to defaults. */
export const EvalProfileInput = z
  .object({
    diet: z.string().optional(),
    allergens: z.array(z.string()).max(20).optional(),
    city: z.string().optional(),
    budget: z.coerce.number().int().min(50).max(100000).optional(),
    name: z.string().max(60).optional(),
    locality: z.string().max(60).optional(),
  })
  .passthrough();

export function evalProfileToUser(input: z.infer<typeof EvalProfileInput>): NewUserInput {
  const diet = normalizeDiet(input.diet ?? 'nonveg');
  if (!diet) throw new CommerceError('VALIDATION_ERROR', 'diet must be one of veg, eggetarian, jain, nonveg.');
  const city = input.city ? normalizeCity(input.city) : DEFAULT_CITY;
  if (!city) throw new CommerceError('VALIDATION_ERROR', `city must be one of ${CITIES.join(', ')}.`);
  return {
    name: input.name || 'Eval user',
    kind: 'eval',
    diet,
    allergens: normalizeAllergens(input.allergens ?? []),
    city,
    locality: input.locality,
    addressLine: 'Eval test address',
    budget: input.budget ?? DEFAULT_BUDGET_INR,
  };
}
