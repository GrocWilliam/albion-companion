// Ranks the craftable items of a category by profit or margin in one crafting city. Every number of a row comes from
// evaluateCraft (all intermediates bought); the full sorted list is cached, pages are sliced per request.
import { CraftError, constantsVersionOf, evaluateCraft } from '../../calc/craft';
import { ttlCache } from '../cache';
import { getItemNames } from '../catalog/items';
import { config } from '../config';
import type { Db } from '../db';
import { watchMissing } from '../market/watchlist';
import { loadCraftDataMany } from './data';
import type { RankingParams } from './query';

export type RankingQuery = RankingParams;
export type RankingRow = {
  itemId: string;
  name: string;
  profitPerBatch: number | null;
  profitPerUnit: number | null;
  margin: number | null;
  stale: boolean;
  warnings: number;
};
export type RankingResult =
  { ok: true; items: RankingRow[]; total: number; constantsVersion: string } | { ok: false; code: 'constants_missing' };

type Ranked = { rows: RankingRow[]; constantsVersion: string };
const cache = ttlCache<Ranked>(config.PRICE_CACHE_SECONDS * 1000, 200);

const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Non-null values first (descending, ties by name then id), then null values by name then id. */
export function sortRows(rows: RankingRow[], sort: 'profit' | 'margin'): RankingRow[] {
  const value = (r: RankingRow) => (sort === 'profit' ? r.profitPerBatch : r.margin);
  return [...rows].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (x === null && y !== null) return 1;
    if (x !== null && y === null) return -1;
    if (x !== null && y !== null && x !== y) return y - x;
    return byCode(a.name, b.name) || byCode(a.itemId, b.itemId);
  });
}

async function computeRanking(
  db: Db,
  q: RankingQuery,
  server: string,
  now: Date,
  staleAfterHours: number,
): Promise<Ranked | null> {
  const { data, rootIds, direct } = await loadCraftDataMany(db, {
    category: q.category,
    cities: [q.craftCity],
    server,
    now,
    staleAfterHours,
  });
  let constantsVersion: string;
  try {
    constantsVersion = constantsVersionOf(data);
  } catch (e) {
    if (e instanceof CraftError && e.code === 'constants_missing') return null;
    throw e;
  }
  if (!rootIds.length) return { rows: [], constantsVersion };

  const names = await getItemNames(db, rootIds, q.lang);
  const rows: RankingRow[] = [];
  for (const itemId of rootIds) {
    const row: RankingRow = {
      itemId,
      name: names[itemId] ?? itemId,
      profitPerBatch: null,
      profitPerUnit: null,
      margin: null,
      stale: false,
      warnings: 0,
    };
    try {
      const r = evaluateCraft(
        {
          itemId,
          batches: 1,
          craftCity: q.craftCity,
          buyCity: q.craftCity,
          sellCity: q.craftCity,
          focus: q.focus,
          premium: q.premium,
          buyStrategy: q.buyStrategy,
          sellStrategy: q.sellStrategy,
          choices: {},
          now: now.toISOString(),
        },
        data,
      );
      row.profitPerBatch = r.perBatch.profit;
      row.profitPerUnit = r.perUnit;
      row.margin = r.marginPct;
      row.stale = r.stale;
      row.warnings = r.warnings.length;
    } catch (e) {
      if (!(e instanceof CraftError)) throw e;
      if (e.code === 'constants_missing') return null;
      // recipe_cycle (and a vanished recipe): listed with null values.
    }
    rows.push(row);
  }
  await watchMissing(db, [...rootIds, ...rootIds.flatMap((id) => direct[id] ?? [])]);
  return { rows: sortRows(rows, q.sort), constantsVersion };
}

/** The ranking page `q.offset`..`q.offset + q.limit` of the category's craftable items on `server` at `now`. */
export async function rankCrafts(
  db: Db,
  q: RankingQuery,
  server: string,
  now: Date,
  staleAfterHours: number = config.STALE_AFTER_HOURS,
): Promise<RankingResult> {
  const key = JSON.stringify([
    q.category,
    q.craftCity,
    q.sort,
    q.focus,
    q.premium,
    q.buyStrategy,
    q.sellStrategy,
    q.lang,
    server,
    staleAfterHours,
  ]);
  let ranked = cache.get(key);
  if (!ranked) {
    const computed = await computeRanking(db, q, server, now, staleAfterHours);
    if (computed === null) return { ok: false, code: 'constants_missing' };
    ranked = computed;
    cache.set(key, ranked);
  }
  return {
    ok: true,
    items: ranked.rows.slice(q.offset, q.offset + q.limit),
    total: ranked.rows.length,
    constantsVersion: ranked.constantsVersion,
  };
}
