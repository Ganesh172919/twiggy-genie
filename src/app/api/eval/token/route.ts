import { createApiToken } from '@/lib/auth/tokens';
import { loadUserContext } from '@/lib/commerce/context';
import { profileView } from '@/lib/commerce/profile';
import { createUser, EvalProfileInput, evalProfileToUser } from '@/lib/commerce/users';
import { getDb } from '@/lib/db/client';
import { env } from '@/lib/env';
import { clientIp, errorResponse, json, rateLimit, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Required test contract:
 *   POST /api/eval/token  {"diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500}
 *   -> 201 {"token": "..."}   (a fresh user with that profile; the token is the MCP bearer token)
 */
export async function POST(request: Request) {
  try {
    if (!env.evalTokenEnabled()) return json({ error: { code: 'FORBIDDEN', message: 'Eval tokens are disabled.' } }, 403);
    rateLimit(`eval:${clientIp(request)}`, 120, 60_000);
    const input = EvalProfileInput.parse(await readJson(request, 16 * 1024));
    const db = await getDb();
    const userId = await createUser(db, evalProfileToUser(input));
    const created = await createApiToken(db, userId, 'eval', env.evalTokenTtlDays());
    const user = await loadUserContext(db, userId);
    const origin = new URL(request.url).origin;
    return json(
      {
        token: created.token,
        token_type: 'Bearer',
        expires_at: created.expiresAt.toISOString(),
        mcp_url: `${origin}/mcp`,
        profile: profileView(user),
      },
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
