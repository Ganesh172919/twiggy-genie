import { createSession } from '@/lib/auth/tokens';
import { loadUserContext } from '@/lib/commerce/context';
import { profileView } from '@/lib/commerce/profile';
import { createUser, SignupInput } from '@/lib/commerce/users';
import { getDb } from '@/lib/db/client';
import { env } from '@/lib/env';
import { assertSameOrigin, clientIp, errorResponse, json, rateLimit, readJson, sessionCookie } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    rateLimit(`signup:${clientIp(request)}`, 10, 60_000);
    const input = SignupInput.parse(await readJson(request, 16 * 1024));
    const db = await getDb();
    const userId = await createUser(db, {
      name: input.name,
      kind: 'registered',
      email: input.email,
      password: input.password,
      diet: input.diet,
      allergens: input.allergens,
      city: input.city,
      locality: input.locality,
      addressLine: input.address_line,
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
