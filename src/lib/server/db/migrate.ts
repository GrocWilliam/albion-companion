// Applies the drizzle/ migrations, recording them in drizzle's journal table (drizzle.__drizzle_migrations).
// CLI: `bun src/lib/server/db/migrate.ts` (or `make migrate`) against $DATABASE_URL.
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate as runMigrations } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../../../drizzle', import.meta.url));

/** Applies every pending migration to the database at `url`; already applied ones are skipped. */
export async function migrate(url: string): Promise<void> {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await runMigrations(drizzle(client), { migrationsFolder: MIGRATIONS_DIR });
  } finally {
    await client.end({ timeout: 5 });
  }
}

if (import.meta.main) {
  const { config } = await import('../config');
  try {
    await migrate(config.DATABASE_URL);
    console.log('migrations applied');
  } catch (e) {
    console.error('migration failed:', e);
    process.exit(1);
  }
}
