import {
  createMcpHandler,
  OAuthError,
  OAuthErrorCode,
  requireBearerAuth,
  type AuthInfo,
  type McpHttpHandler,
} from '@modelcontextprotocol/server';
import { verifyApiToken } from '../auth/tokens';
import { getDb } from '../db/client';
import { createTwiggyMcpServer } from './server';

declare global {
  var __twiggyMcpHandler: McpHttpHandler | undefined;
}

/**
 * One stateless Streamable HTTP handler: every request gets a fresh McpServer built for the
 * caller in `authInfo`. Nothing is kept between requests, so it runs on serverless hosts and
 * scales horizontally. Serves 2026-07-28 clients and, statelessly, 2025-era clients.
 */
export function getMcpHandler(): McpHttpHandler {
  globalThis.__twiggyMcpHandler ??= createMcpHandler(
    ({ authInfo }) => {
      const userId = authInfo?.extra?.userId;
      if (typeof userId !== 'string') throw new Error('MCP request reached the server without a verified user');
      const channel = authInfo?.extra?.channel === 'genie' ? 'genie' : 'mcp';
      return createTwiggyMcpServer({ userId, channel });
    },
    { onerror: (error) => console.error('[mcp]', error.message) },
  );
  return globalThis.__twiggyMcpHandler;
}

/** Verifies `Authorization: Bearer twg_...` against the hashed tokens in the database. */
export const twiggyTokenVerifier = {
  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const db = await getDb();
    const verified = await verifyApiToken(db, token);
    if (!verified) {
      throw new OAuthError(
        OAuthErrorCode.InvalidToken,
        'Invalid, expired or revoked token. Create one with POST /api/eval/token or on the Connect page.',
      );
    }
    return {
      token,
      clientId: `user:${verified.userId}`,
      scopes: ['twiggy'],
      expiresAt: Math.floor(verified.expiresAt.getTime() / 1000),
      extra: { userId: verified.userId, channel: 'mcp' },
    };
  },
};

const bearerGate = requireBearerAuth({ verifier: twiggyTokenVerifier });

const CORS_HEADERS: Record<string, string> = {
  // Bearer tokens, not cookies, authenticate /mcp, so allowing any origin is safe here.
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
  'access-control-allow-headers':
    'authorization, content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id',
  'access-control-expose-headers': 'mcp-session-id, mcp-protocol-version, www-authenticate',
  'access-control-max-age': '86400',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export async function handleMcpHttp(request: Request): Promise<Response> {
  const auth = await bearerGate(request);
  if (auth instanceof Response) return withCors(auth);
  return withCors(await getMcpHandler().fetch(request, { authInfo: auth }));
}

export function mcpPreflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
