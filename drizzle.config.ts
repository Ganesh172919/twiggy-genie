import { defineConfig } from 'drizzle-kit';

// `npm run db:generate` turns src/lib/db/schema.ts into SQL migrations under ./drizzle.
// Migrations are applied by `npm run db:setup` (Postgres) or automatically for local PGlite.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/lib/db/schema.ts',
  out: './drizzle',
});
