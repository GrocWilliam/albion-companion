// Game constants in force on a date, and the version of the constants shown on the About page.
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

export type GameConstants = {
  constants: Record<string, { value: number; effectiveFrom: string }>;
  cityBonuses: string[];
};

/**
 * For each non-city-bonus key, the row with the latest `effective_from` ≤ onDate; city bonuses are the
 * `city_bonus:*` keys carrying the newest `effective_from` (≤ onDate) among the `city_bonus:*` rows.
 */
export async function getGameConstants(db: Db, onDate: string): Promise<GameConstants> {
  const rows = (await db.execute(sql`
    select distinct on (key) key, value::float8 as value, to_char(effective_from, 'YYYY-MM-DD') as effective_from
    from game_constants
    where effective_from <= ${onDate}::date and not starts_with(key, 'city_bonus:')
    order by key, effective_from desc
  `)) as unknown as { key: string; value: number; effective_from: string }[];
  const bonuses = (await db.execute(sql`
    select key from game_constants
    where starts_with(key, 'city_bonus:') and effective_from = (
      select max(effective_from) from game_constants
      where starts_with(key, 'city_bonus:') and effective_from <= ${onDate}::date
    )
    order by key collate "C"
  `)) as unknown as { key: string }[];
  const constants: GameConstants['constants'] = {};
  for (const r of rows) constants[r.key] = { value: Number(r.value), effectiveFrom: r.effective_from };
  return { constants, cityBonuses: bonuses.map((r) => r.key) };
}
