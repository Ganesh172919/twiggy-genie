import { and, desc, eq, gt, isNull, lt, or } from 'drizzle-orm';
import { newSecretToken, sha256Hex } from '../ids';
import type { Db } from '../db/client';
import { apiTokens, sessions } from '../db/schema';

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// MCP / API bearer tokens. The raw token is shown once; we store only its SHA-256.
// ---------------------------------------------------------------------------

export interface CreatedToken {
  id: string;
  token: string;
  prefix: string;
  label: string;
  expiresAt: Date;
}

export async function createApiToken(db: Db, userId: string, label: string, ttlDays: number): Promise<CreatedToken> {
  const token = newSecretToken('twg');
  const expiresAt = new Date(Date.now() + ttlDays * DAY_MS);
  const prefix = token.slice(0, 10);
  const [row] = await db
    .insert(apiTokens)
    .values({ userId, tokenHash: sha256Hex(token), prefix, label: label.slice(0, 60), expiresAt })
    .returning({ id: apiTokens.id });
  return { id: row.id, token, prefix, label, expiresAt };
}

export interface VerifiedToken {
  userId: string;
  tokenId: string;
  expiresAt: Date;
}

const LAST_USED_WRITE_INTERVAL_MS = 5 * 60_000;

export async function verifyApiToken(db: Db, token: string): Promise<VerifiedToken | null> {
  if (!/^twg_[A-Za-z0-9_-]{20,}$/.test(token)) return null;
  const now = new Date();
  const [row] = await db
    .select()
    .from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, sha256Hex(token)), isNull(apiTokens.revokedAt), gt(apiTokens.expiresAt, now)))
    .limit(1);
  if (!row) return null;
  // Throttled so every MCP call does not turn into a write.
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_WRITE_INTERVAL_MS) {
    await db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.id));
  }
  return { userId: row.userId, tokenId: row.id, expiresAt: row.expiresAt };
}

export async function listApiTokens(db: Db, userId: string) {
  const rows = await db
    .select({
      id: apiTokens.id,
      prefix: apiTokens.prefix,
      label: apiTokens.label,
      createdAt: apiTokens.createdAt,
      expiresAt: apiTokens.expiresAt,
      lastUsedAt: apiTokens.lastUsedAt,
      revokedAt: apiTokens.revokedAt,
    })
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt))
    .limit(50);
  return rows;
}

export async function revokeApiToken(db: Db, userId: string, tokenId: string): Promise<boolean> {
  const rows = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, tokenId), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
    .returning({ id: apiTokens.id });
  return rows.length === 1;
}

// ---------------------------------------------------------------------------
// Browser sessions (HTTP-only cookie). Same idea: random token, hashed at rest.
// ---------------------------------------------------------------------------

export async function createSession(db: Db, userId: string, ttlDays: number) {
  const token = newSecretToken('sess');
  const expiresAt = new Date(Date.now() + ttlDays * DAY_MS);
  await db.insert(sessions).values({ id: sha256Hex(token), userId, expiresAt });
  // Opportunistic cleanup of this user's expired sessions.
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  return { token, expiresAt };
}

export async function userIdForSession(db: Db, token: string): Promise<string | null> {
  if (!/^sess_[A-Za-z0-9_-]{20,}$/.test(token)) return null;
  const [row] = await db
    .select({ userId: sessions.userId })
    .from(sessions)
    .where(and(eq(sessions.id, sha256Hex(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return row?.userId ?? null;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(or(eq(sessions.id, sha256Hex(token)), lt(sessions.expiresAt, new Date())));
}
