import { sql } from 'drizzle-orm';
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
    return json({ ok: true, restaurants: r.n, dishes: d.n, llm_configured: Boolean(llmKeyPresent()) });
  } catch (error) {
    console.error('[health]', error);
    return json({ ok: false, error: 'database unavailable' }, 503);
  }
}

function llmKeyPresent() {
  return (
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GROQ_API_KEY ||
    process.env.OPENROUTER_API_KEY ||
    process.env.LLM_API_KEY
  );
}
