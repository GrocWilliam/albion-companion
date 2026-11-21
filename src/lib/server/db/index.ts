// The app's database client (postgres.js through drizzle-orm). postgres.js connects lazily, on the first query, so the
// app starts even when the database is down. Only routes and CLIs import this module (docs/architecture.md).
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { config } from '../config';
import * as schema from './schema';

export function createDb(url: string) {
  const client = postgres(url, { onnotice: () => {}, connect_timeout: 5 });
  return drizzle(client, { schema });
}

export type Db = ReturnType<typeof createDb>;

export const db: Db = createDb(config.DATABASE_URL);
