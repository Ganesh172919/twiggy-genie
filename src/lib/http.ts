import { ZodError } from 'zod';
import { userIdForSession, verifyApiToken } from './auth/tokens';
import { loadUserContext, type UserContext } from './commerce/context';
import { CommerceError, isCommerceError } from './commerce/errors';
import { getDb, type Db } from './db/client';

export const SESSION_COOKIE = 'twg_session';

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(data, { status, headers: { 'cache-control': 'no-store', ...headers } });
}

export function errorResponse(error: unknown): Response {
  if (isCommerceError(error)) return json(error.toJSON(), error.status);
  if (error instanceof ZodError) {
    return json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid request.',
          details: { issues: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) },
        },
      },
      400,
    );
  }
  if (error instanceof SyntaxError) {
    return json({ error: { code: 'VALIDATION_ERROR', message: 'Request body must be valid JSON.' } }, 400);
  }
  console.error('[api] unexpected error', error);
  return json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.' } }, 500);
}

export async function readJson(req: Request, maxBytes = 256 * 1024): Promise<unknown> {
  const length = Number(req.headers.get('content-length'));
  if (length > maxBytes) throw new CommerceError('VALIDATION_ERROR', 'Request body is too large.', { status: 413 });
  const text = await req.text();
  if (Buffer.byteLength(text, 'utf8') > maxBytes)
    throw new CommerceError('VALIDATION_ERROR', 'Request body is too large.', { status: 413 });
  return text ? JSON.parse(text) : {};
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) {
      try {
        return decodeURIComponent(rest.join('='));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function sessionCookie(token: string, expiresAt: Date): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function clearSessionCookie(): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

export interface Principal {
  userId: string;
  via: 'token' | 'session';
}

/** Bearer token (MCP clients, eval harness, scripts) or the browser session cookie. */
export async function resolvePrincipal(req: Request, db: Db): Promise<Principal | null> {
  const auth = req.headers.get('authorization');
  if (auth) {
    const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
    if (!match) return null;
    const verified = await verifyApiToken(db, match[1].trim());
    return verified ? { userId: verified.userId, via: 'token' } : null;
  }
  const cookie = readCookie(req, SESSION_COOKIE);
  if (!cookie) return null;
  const userId = await userIdForSession(db, cookie);
  return userId ? { userId, via: 'session' } : null;
}

/**
 * CSRF defence for cookie-authenticated writes: browsers always send Origin on cross-site
 * POSTs, so a mismatch with the Host means another site is trying to use the session.
 */
export function crossSiteWrite(req: Request): boolean {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return false;
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== (req.headers.get('x-forwarded-host') ?? req.headers.get('host'));
  } catch {
    return true;
  }
}

export function assertSameOrigin(req: Request): void {
  if (crossSiteWrite(req)) throw new CommerceError('FORBIDDEN', 'Cross-site request blocked.', { status: 403 });
}

export interface AuthedContext {
  db: Db;
  user: UserContext;
  principal: Principal;
}

/** Runs `fn` for the authenticated user and maps errors to JSON responses. */
export async function withUser(req: Request, fn: (ctx: AuthedContext) => Promise<unknown>): Promise<Response> {
  try {
    const db = await getDb();
    const principal = await resolvePrincipal(req, db);
    if (!principal) {
      return json({ error: { code: 'UNAUTHORIZED', message: 'Log in, or send Authorization: Bearer <token>.' } }, 401);
    }
    if (principal.via === 'session' && crossSiteWrite(req)) {
      return json({ error: { code: 'FORBIDDEN', message: 'Cross-site request blocked.' } }, 403);
    }
    const user = await loadUserContext(db, principal.userId);
    const result = await fn({ db, user, principal });
    return result instanceof Response ? result : json(result);
  } catch (error) {
    return errorResponse(error);
  }
}

export function clientIp(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'local';
}

// Best-effort, per-instance rate limiter. Enough to slow down password guessing and
// account spam; a shared store (e.g. Upstash Redis) would be the next step at scale.
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 10_000) {
      for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
    }
    return;
  }
  bucket.count++;
  if (bucket.count > limit) {
    throw new CommerceError('RATE_LIMITED', 'Too many requests. Try again in a minute.', { status: 429 });
  }
}
