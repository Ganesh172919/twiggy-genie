import { sql } from 'drizzle-orm';
import { isModelConfigured } from '@/lib/agent/model';
import { getDb } from '@/lib/db/client';
import { dishes, restaurants } from '@/lib/db/schema';
import { json } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = await getDb();
    const [[r], [d]] = await Promise.all([
      db.select({ n: sql<number>`count(*)::int` }).from(restaurants),
      db.select({ n: sql<number>`count(*)::int` }).from(dishes),
    ]);
    return json({ ok: true, restaurants: r.n, dishes: d.n, llm_configured: isModelConfigured() });
  } catch (error) {
    console.error('[health]', error);
    return json({ ok: false, error: 'database unavailable' }, 503);
  }
}
