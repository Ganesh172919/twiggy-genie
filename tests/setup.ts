import { afterAll, beforeAll } from 'vitest';
import { createPgliteDb, setDbForTesting } from '@/lib/db/client';

// Local production credentials must never turn hermetic tests into live API/database calls.
for (const key of ['DATABASE_URL', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'LLM_API_KEY']) {
  delete process.env[key];
}
process.env.GENIE_MODEL = 'google:gemini-3.5-flash-lite';

// Each test file gets a fresh in-memory Postgres (PGlite) with migrations and the full dataset.
beforeAll(async () => {
  setDbForTesting(await createPgliteDb('memory://'));
});

afterAll(() => {
  setDbForTesting(undefined);
});
