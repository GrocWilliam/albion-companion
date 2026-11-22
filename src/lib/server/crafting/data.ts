// Loads everything evaluateCraft needs for one item from the database: recipe tree, items, prices, constants.
import { and, eq, inArray, sql } from 'drizzle-orm';
import { LOCATIONS } from '../../../../importer/locations';
import type { CityPrice, CraftData } from '../../calc/craft';
import type { Db } from '../db';
import { items, recipes } from '../db/schema';
import { getLatestPricesCached } from '../market/prices';
import { getGameConstants } from './constants';

/** Recipe levels walked below the root (the calculator buys everything at depth 5). */
const MAX_DEPTH = 5;
const HISTORY_WINDOW_MS = 48 * 3600 * 1000;

export type LoadCraftDataInput = { itemId: string; server: string; now: Date; staleAfterHours: number };

/** `Number(stats.itemvalue)` when it is a finite number, else null. */
export function itemValueOf(stats: Record<string, unknown> | null | undefined): number | null {
  const raw = stats?.itemvalue;
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Every id of the recipe tree (root first), recipes walked breadth-first to depth 5; null when the root has none. */
async function loadRecipes(db: Db, rootId: string) {
  const out: CraftData['recipes'] = {};
  const ids = [rootId];
  const seen = new Set(ids);
  let level = [rootId];
  for (let depth = 0; depth < MAX_DEPTH && level.length; depth++) {
    const rows = await db
      .select({ itemId: recipes.itemId, resources: recipes.resources, outputCount: recipes.outputCount })
      .from(recipes)
      .where(and(inArray(recipes.itemId, level), eq(recipes.variant, 0)));
    const next: string[] = [];
    for (const r of rows) {
      out[r.itemId] = {
        resources: r.resources.map((x) => ({ itemId: x.item_id, count: x.count })),
        outputCount: r.outputCount,
      };
      for (const res of r.resources) {
        if (seen.has(res.item_id)) continue;
        seen.add(res.item_id);
        ids.push(res.item_id);
        next.push(res.item_id);
      }
    }
    level = next;
  }
  return out[rootId] ? { recipes: out, ids } : null;
}

/** Item count of the latest daily (scale 24) history row of the last 48 h, per item and city. */
async function loadCounts(db: Db, ids: string[], server: string, now: Date): Promise<Map<string, number>> {
  const since = new Date(now.getTime() - HISTORY_WINDOW_MS).toISOString();
  const rows = (await db.execute(sql`
    select distinct on (item_id, location_id) item_id, location_id, item_count
    from price_history
    where server = ${server} and quality = 1 and scale = 24 and ts >= ${since}::timestamptz
      and item_id in (${sql.join(
        ids.map((i) => sql`${i}`),
        sql`, `,
      )})
    order by item_id, location_id, ts desc
  `)) as unknown as { item_id: string; location_id: string; item_count: string | number | null }[];
  return new Map(
    rows.map((r) => [`${r.item_id}\u0000${r.location_id}`, r.item_count == null ? 0 : Number(r.item_count)]),
  );
}

/** CraftData for `itemId` (quality 1, recipe variant 0, constants at now's UTC date); null when it has no recipe. */
export async function loadCraftData(db: Db, input: LoadCraftDataInput): Promise<CraftData | null> {
  const tree = await loadRecipes(db, input.itemId);
  if (!tree) return null;
  const { ids } = tree;

  const itemRows = await db
    .select({
      itemId: items.itemId,
      category: items.category,
      subcategory: items.subcategory,
      stats: items.stats,
    })
    .from(items)
    .where(inArray(items.itemId, ids));
  const itemData: CraftData['items'] = {};
  for (const r of itemRows) {
    itemData[r.itemId] = {
      category: r.category ?? '',
      subcategory: r.subcategory ?? '',
      itemValue: itemValueOf(r.stats),
    };
  }

  const cities = LOCATIONS.map((l) => l.locationId);
  const priceRows = await getLatestPricesCached(
    db,
    { itemIds: ids, cities, quality: 1, server: input.server },
    input.staleAfterHours,
    input.now,
  );
  const counts = await loadCounts(db, ids, input.server, input.now);
  const byKey = new Map(priceRows.map((r) => [`${r.itemId}\u0000${r.locationId}`, r]));
  const prices: CraftData['prices'] = {};
  for (const id of ids) {
    const perCity: Record<string, CityPrice> = {};
    for (const city of cities) {
      const key = `${id}\u0000${city}`;
      const r = byKey.get(key);
      perCity[city] = {
        sellPriceMin: r?.sellPriceMin ?? null,
        sellPriceMinDate: r?.sellPriceMinDate ?? null,
        buyPriceMax: r?.buyPriceMax ?? null,
        buyPriceMaxDate: r?.buyPriceMaxDate ?? null,
        count24h: counts.get(key) ?? 0,
      };
    }
    prices[id] = perCity;
  }

  const { constants, cityBonuses } = await getGameConstants(db, input.now.toISOString().slice(0, 10));
  return {
    recipes: tree.recipes,
    items: itemData,
    prices,
    constants,
    cityBonuses,
    staleAfterHours: input.staleAfterHours,
  };
}
