// Game constants for the About page tests: rows in game_constants and getConstantsVersion(db) on a database.
// Actions and reads only: the expected values stay in the frozen tests.
import { insertRow, type Sql } from './db.ts';

/** Empties game_constants. */
export async function clearGameConstants(sql: Sql): Promise<void> {
  await sql`delete from game_constants`;
}

/** Adds one constant row effective from `effectiveFrom` (YYYY-MM-DD). */
export async function addGameConstant(sql: Sql, effectiveFrom: string, key = 'acceptance_constant'): Promise<void> {
  const r = await insertRow(sql, 'game_constants', { key, value: 1, effective_from: effectiveFrom, source: 'acceptance' });
  if (!r.ok) throw new Error(`inserting a game_constants row failed: ${r.message}`);
}

/** getConstantsVersion(db) from the shell module, on the database at `url` (its pool is ended afterwards). */
export async function constantsVersionOf(url: string): Promise<string | null> {
  const { createDb } = await import('../../../src/lib/server/db/index.ts');
  const { getConstantsVersion } = await import('../../../src/lib/server/shell/constants.ts');
  const db = createDb(url);
  try {
    return await getConstantsVersion(db);
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
