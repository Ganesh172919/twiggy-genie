import { deleteSession } from '@/lib/auth/tokens';
import { getDb } from '@/lib/db/client';
import { assertSameOrigin, clearSessionCookie, errorResponse, json, readCookie, SESSION_COOKIE } from '@/lib/http';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const token = readCookie(request, SESSION_COOKIE);
    if (token) await deleteSession(await getDb(), token);
    return json({ ok: true }, 200, { 'set-cookie': clearSessionCookie() });
  } catch (error) {
    return errorResponse(error);
  }
}
