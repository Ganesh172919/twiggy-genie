import { z } from 'zod';
import { createSession } from '@/lib/auth/tokens';
import { loadUserContext } from '@/lib/commerce/context';
import { CommerceError } from '@/lib/commerce/errors';
import { profileView } from '@/lib/commerce/profile';
import { createUser } from '@/lib/commerce/users';
import { normalizeDiet } from '@/lib/domain/diet';
import { normalizeCity } from '@/lib/domain/geo';
import { getDb } from '@/lib/db/client';
import { env } from '@/lib/env';
import { assertSameOrigin, clientIp, errorResponse, json, rateLimit, readJson, sessionCookie } from '@/lib/http';

export const runtime = 'nodejs';

const DemoInput = z.object({
  city: z.string().default('Bengaluru'),
  diet: z.string().default('veg'),
  allergens: z.array(z.string().max(40)).max(10).default([]),
  locality: z.string().max(60).optional(),
  budget: z.number().int().min(50).max(100000).default(500),
});

/** "Try it without signing up": a fresh guest account with the chosen profile. */
export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`demo:${clientIp(request)}`, 20, 60_000);
    const input = DemoInput.parse(await readJson(request, 8 * 1024));
    const city = normalizeCity(input.city);
    const diet = normalizeDiet(input.diet);
    if (!city || !diet) throw new CommerceError('VALIDATION_ERROR', 'Unknown city or diet.');
    const db = await getDb();
    const userId = await createUser(db, {
      name: 'Guest',
      kind: 'demo',
      diet,
      allergens: input.allergens,
      city,
      locality: input.locality,
      addressLine: 'Guest address (demo)',
      budget: input.budget,
    });
    const session = await createSession(db, userId, env.sessionTtlDays());
    return json({ profile: profileView(await loadUserContext(db, userId)) }, 201, {
      'set-cookie': sessionCookie(session.token, session.expiresAt),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
