import { afterAll, beforeAll } from 'vitest';
import { createPgliteDb, setDbForTesting } from '@/lib/db/client';

// Each test file gets a fresh in-memory Postgres (PGlite) with migrations and the full dataset.
beforeAll(async () => {
  setDbForTesting(await createPgliteDb('memory://'));
});

afterAll(() => {
  setDbForTesting(undefined);
});
