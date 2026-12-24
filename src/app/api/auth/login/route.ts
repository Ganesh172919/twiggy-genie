import { createSession } from '@/lib/auth/tokens';
import { loadUserContext } from '@/lib/commerce/context';
import { profileView } from '@/lib/commerce/profile';
import { authenticate, LoginInput } from '@/lib/commerce/users';
import { getDb } from '@/lib/db/client';
import { env } from '@/lib/env';
import { assertSameOrigin, clientIp, errorResponse, json, rateLimit, readJson, sessionCookie } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = LoginInput.parse(await readJson(request, 8 * 1024));
    rateLimit(`login:${clientIp(request)}`, 20, 60_000);
    rateLimit(`login:${input.email.toLowerCase()}`, 10, 60_000);
    const db = await getDb();
    const userId = await authenticate(db, input.email, input.password);
    const session = await createSession(db, userId, env.sessionTtlDays());
    return json({ profile: profileView(await loadUserContext(db, userId)) }, 200, {
      'set-cookie': sessionCookie(session.token, session.expiresAt),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
