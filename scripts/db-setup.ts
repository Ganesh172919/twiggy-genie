/**
 * Applies migrations and seeds the catalogue.
 *   DATABASE_URL set   -> Postgres (Neon/Supabase). Runs during `vercel-build`.
 *   DATABASE_URL unset -> local PGlite in ./.data/pglite.
 */
import './load-env';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { createPgliteDb, MIGRATIONS_DIR, type Db } from '../src/lib/db/client';
import * as schema from '../src/lib/db/schema';
import { seedCatalog } from '../src/lib/db/seed';

const LOCK_KEY = 727_001; // arbitrary: serialises concurrent setups (e.g. two deploys)

async function setupPostgres(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('select pg_advisory_lock($1)', [LOCK_KEY]);
    const db = drizzle(client, { schema }) as unknown as Db;
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_DIR });
    const result = await seedCatalog(db);
    report(result);
    await client.query('select pg_advisory_unlock($1)', [LOCK_KEY]);
  } finally {
    await client.end();
  }
}

function report(result: Awaited<ReturnType<typeof seedCatalog>>) {
  console.log(`Seeded ${result.restaurants} restaurants and ${result.dishes} dishes.`);
  if (result.flaggedDescriptions.length > 0) {
    console.log(`Removed instruction-like text from ${result.flaggedDescriptions.length} restaurant descriptions:`);
    for (const f of result.flaggedDescriptions) console.log(`  ${f.id}: ${f.flags.join(', ')}`);
  }
}

async function main() {
  // Migrations use a session connection: transaction poolers cannot retain advisory locks.
  const url = process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
  if (url) {
    console.log('Setting up Postgres from DATABASE_URL...');
    await setupPostgres(url);
  } else {
    console.log('DATABASE_URL not set: setting up local PGlite in ./.data/pglite ...');
    const db = await createPgliteDb(process.env.PGLITE_DIR || '.data/pglite');
    report(await seedCatalog(db));
  }
  console.log('Database ready.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
