import { cookies } from 'next/headers';
import { userIdForSession } from './auth/tokens';
import { loadUserContext, type UserContext } from './commerce/context';
import { getDb } from './db/client';
import { SESSION_COOKIE } from './http';

/** The logged-in user for server components, or null. */
export async function getSessionUser(): Promise<UserContext | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const userId = await userIdForSession(db, token);
  if (!userId) return null;
  try {
    return await loadUserContext(db, userId);
  } catch {
    return null;
  }
}
