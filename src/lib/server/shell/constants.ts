// Version of the game constants the app runs on, shown on the About page.
import { sql } from 'drizzle-orm';
import type { Db } from '../db';
import { gameConstants } from '../db/schema';

/** The most recent `effective_from` of game_constants as YYYY-MM-DD, or null when the table is empty. */
export async function getConstantsVersion(db: Db): Promise<string | null> {
  const [row] = await db
    .select({ version: sql<string | null>`max(${gameConstants.effectiveFrom})` })
    .from(gameConstants);
  return row?.version ?? null;
}
