import path from 'node:path';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type DbOrTx = Db | Tx;

declare global {
  // Survives Next.js hot reloads in development so we keep one pool / one PGlite instance.
  var __twiggyDb: Promise<Db> | undefined;
}

export const MIGRATIONS_DIR = path.join(process.cwd(), 'drizzle');

/**
 * Production and Vercel use DATABASE_URL (Neon, Supabase, any Postgres) through `pg`.
 * Without it we fall back to PGlite, a WASM build of Postgres, so the app, tests and
 * evals run locally with zero setup. PGLITE_DIR=memory:// gives a throwaway database.
 */
export function getDb(): Promise<Db> {
  globalThis.__twiggyDb ??= createDb().catch((error) => {
    globalThis.__twiggyDb = undefined;
    throw error;
  });
  return globalThis.__twiggyDb;
}

/** Test helper: point the singleton at a specific database. */
export function setDbForTesting(db: Db | undefined): void {
  globalThis.__twiggyDb = db ? Promise.resolve(db) : undefined;
}

async function createDb(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) return createPostgresDb(url);
  if (process.env.VERCEL) {
    throw new Error('DATABASE_URL is not set. Add a Postgres connection string to the Vercel project.');
  }
  return createPgliteDb(process.env.PGLITE_DIR || path.join(process.cwd(), '.data', 'pglite'));
}

export async function createPostgresDb(url: string): Promise<Db> {
  const [{ Pool }, { drizzle }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres')]);
  const pool = new Pool({
    connectionString: url,
    max: Number(process.env.DB_POOL_MAX ?? 5),
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  return drizzle(pool, { schema });
}

/**
 * Creates a PGlite database, applies migrations and seeds the catalogue if it is empty.
 * Local development and tests only: the imports are hidden from the bundler so the ~15 MB
 * WASM build of Postgres is never shipped to Vercel.
 */
export async function createPgliteDb(dataDir: string): Promise<Db> {
  const [{ PGlite }, { drizzle }, { migrate }, { seedCatalog }] = await Promise.all([
    import(/* turbopackIgnore: true */ '@electric-sql/pglite'),
    import(/* turbopackIgnore: true */ 'drizzle-orm/pglite'),
    import(/* turbopackIgnore: true */ 'drizzle-orm/pglite/migrator'),
    import('./seed'),
  ]);
  if (dataDir !== 'memory://') {
    const { mkdir } = await import('node:fs/promises');
    await mkdir(/* turbopackIgnore: true */ dataDir, { recursive: true }); // PGlite does not create parent folders
  }
  const client = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
  // Both drivers expose the same query builder; the cast only unifies the driver-specific type.
  const typed = db as unknown as Db;
  await seedCatalog(typed, { onlyIfEmpty: true });
  return typed;
}
