import { z } from 'zod';
import { createApiToken, listApiTokens } from '@/lib/auth/tokens';
import { CommerceError } from '@/lib/commerce/errors';
import { env } from '@/lib/env';
import { json, readJson, withUser } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CreateTokenInput = z.object({ label: z.string().trim().min(1).max(60).default('MCP client') });

export const GET = (request: Request) =>
  withUser(request, async ({ db, user }) => ({ tokens: await listApiTokens(db, user.userId) }));

/** Creates a bearer token for an MCP client. The raw token is returned once and never stored. */
export const POST = (request: Request) =>
  withUser(request, async ({ db, user, principal }) => {
    // A token cannot mint more tokens: only the logged-in user, in the browser, can.
    if (principal.via !== 'session') throw new CommerceError('FORBIDDEN', 'Create tokens from the Twiggy web app.');
    const input = CreateTokenInput.parse(await readJson(request, 4 * 1024));
    const created = await createApiToken(db, user.userId, input.label, env.apiTokenTtlDays());
    return json(
      {
        id: created.id,
        token: created.token,
        prefix: created.prefix,
        label: created.label,
        expires_at: created.expiresAt.toISOString(),
        mcp_url: `${new URL(request.url).origin}/mcp`,
      },
      201,
    );
  });
