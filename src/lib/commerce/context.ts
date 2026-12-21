import { eq } from 'drizzle-orm';
import type { City, Diet } from '../domain/constants';
import type { DbOrTx } from '../db/client';
import { profiles, users } from '../db/schema';
import { CommerceError } from './errors';

export interface UserProfile {
  diet: Diet;
  allergens: string[];
  city: City;
  locality: string;
  addressLine: string;
  lat: number;
  lng: number;
  budget: number;
}

/** The authenticated caller. Every commerce function takes this, never a user id from input. */
export interface UserContext {
  userId: string;
  name: string;
  email: string | null;
  kind: 'registered' | 'demo' | 'eval';
  profile: UserProfile;
}

export async function loadUserContext(db: DbOrTx, userId: string): Promise<UserContext> {
  const rows = await db
    .select({ user: users, profile: profiles })
    .from(users)
    .innerJoin(profiles, eq(profiles.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new CommerceError('UNAUTHORIZED', 'User not found.', { status: 401 });
  return {
    userId: row.user.id,
    name: row.user.name,
    email: row.user.email,
    kind: row.user.kind,
    profile: {
      diet: row.profile.diet,
      allergens: row.profile.allergens,
      city: row.profile.city as City,
      locality: row.profile.locality,
      addressLine: row.profile.addressLine,
      lat: row.profile.lat,
      lng: row.profile.lng,
      budget: row.profile.budget,
    },
  };
}

export function deliveryAddress(profile: UserProfile): string {
  return [profile.addressLine, profile.locality, profile.city].filter(Boolean).join(', ');
}
