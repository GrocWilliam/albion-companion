// Loads everything evaluateCraft needs from the database: recipe trees, items, prices, constants. One item
// (loadCraftData) or many roots at once (loadCraftDataMany), assembled the same way with a fixed number of queries.
import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { LOCATIONS } from '../../../../importer/locations';
import type { CityPrice, CraftData } from '../../calc/craft';
import type { Db } from '../db';
import { items, recipes } from '../db/schema';
import { getLatestPrices, getLatestPricesCached, type PriceRow } from '../market/prices';
import { getGameConstants } from './constants';

/** Recipe levels walked below the root (the calculator buys everything at depth 5). */
const MAX_DEPTH = 5;
const HISTORY_WINDOW_MS = 48 * 3600 * 1000;

export type LoadCraftDataInput = { itemId: string; server: string; now: Date; staleAfterHours: number };
export type LoadCraftDataManyInput = ({ rootIds: string[] } | { category: string }) & {
  cities: string[];
  server: string;
  now: Date;
  staleAfterHours: number;
};
/** CraftData shared by every root, the roots that have a variant-0 recipe, and each root's direct resources. */
export type CraftDataMany = { data: CraftData; rootIds: string[]; direct: Record<string, string[]> };

/** `Number(stats.itemvalue)` when it is a finite number, else null. */
export function itemValueOf(stats: Record<string, unknown> | null | undefined): number | null {
  const raw = stats?.itemvalue;
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

const idList = (ids: string[]) =>
  sql.join(
    ids.map((i) => sql`${i}`),
    sql`, `,
  );

/**
 * Variant-0 recipes of the trees under `rootIds` in one recursive query: recipes of the nodes found at depth < 5,
 * and every id of the trees (roots first, then by depth and id).
 */
async function loadRecipeTrees(db: Db, rootIds: string[]) {
  const out: CraftData['recipes'] = {};
  if (!rootIds.length) return { recipes: out, ids: [] as string[] };
  const rows = (await db.execute(sql`
    with recursive tree(item_id, depth) as (
      select v.item_id, 0 from (values ${sql.join(
        rootIds.map((i) => sql`(${i}::text)`),
        sql`, `,
      )}) as v(item_id)
      union
      select res->>'item_id', t.depth + 1
      from tree t
      join recipes r on r.item_id = t.item_id and r.variant = 0
      cross join jsonb_array_elements(r.resources) as res
      where t.depth < ${MAX_DEPTH}
    ),
    nodes as (select item_id, min(depth) as depth from tree group by item_id)
    select n.item_id, n.depth, r.resources, r.output_count
    from nodes n
    left join recipes r on r.item_id = n.item_id and r.variant = 0 and n.depth < ${MAX_DEPTH}
    order by n.depth, n.item_id collate "C"
  `)) as unknown as {
    item_id: string;
    depth: number;
    resources: { item_id: string; count: number }[] | null;
    output_count: number | null;
  }[];
  const roots = new Set(rootIds);
  const ids = [...rootIds];
  for (const r of rows) {
    if (!roots.has(r.item_id)) ids.push(r.item_id);
    if (r.resources && r.output_count !== null) {
      out[r.item_id] = {
        resources: r.resources.map((x) => ({ itemId: x.item_id, count: x.count })),
        outputCount: Number(r.output_count),
      };
    }
  }
  return { recipes: out, ids };
}

/** Item count of the latest daily (scale 24) history row of the last 48 h, per item and city. */
async function loadCounts(db: Db, ids: string[], server: string, now: Date): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const since = new Date(now.getTime() - HISTORY_WINDOW_MS).toISOString();
  const rows = (await db.execute(sql`
    select distinct on (item_id, location_id) item_id, location_id, item_count
    from price_history
    where server = ${server} and quality = 1 and scale = 24 and ts >= ${since}::timestamptz
      and item_id in (${idList(ids)})
    order by item_id, location_id, ts desc
  `)) as unknown as { item_id: string; location_id: string; item_count: string | number | null }[];
  return new Map(
    rows.map((r) => [`${r.item_id}\u0000${r.location_id}`, r.item_count == null ? 0 : Number(r.item_count)]),
  );
}

/** Category, subcategory and item value of `ids`, in one query. */
async function loadItems(db: Db, ids: string[]): Promise<CraftData['items']> {
  const itemData: CraftData['items'] = {};
  if (!ids.length) return itemData;
  const itemRows = await db
    .select({
      itemId: items.itemId,
      category: items.category,
      subcategory: items.subcategory,
      stats: items.stats,
    })
    .from(items)
    .where(inArray(items.itemId, ids));
  for (const r of itemRows) {
    itemData[r.itemId] = {
      category: r.category ?? '',
      subcategory: r.subcategory ?? '',
      itemValue: itemValueOf(r.stats),
    };
  }
  return itemData;
}

/** Item → city → price for every id and city (null prices where no row), with the 48 h counts. */
function assemblePrices(
  ids: string[],
  cities: string[],
  priceRows: PriceRow[],
  counts: Map<string, number>,
): CraftData['prices'] {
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
  return prices;
}

const constantsDate = (now: Date) => now.toISOString().slice(0, 10);

/** CraftData for `itemId` (quality 1, recipe variant 0, constants at now's UTC date); null when it has no recipe. */
export async function loadCraftData(db: Db, input: LoadCraftDataInput): Promise<CraftData | null> {
  const tree = await loadRecipeTrees(db, [input.itemId]);
  if (!tree.recipes[input.itemId]) return null;
  const { ids } = tree;
  const itemData = await loadItems(db, ids);
  const cities = LOCATIONS.map((l) => l.locationId);
  const priceRows = await getLatestPricesCached(
    db,
    { itemIds: ids, cities, quality: 1, server: input.server },
    input.staleAfterHours,
    input.now,
  );
  const counts = await loadCounts(db, ids, input.server, input.now);
  const { constants, cityBonuses } = await getGameConstants(db, constantsDate(input.now));
  return {
    recipes: tree.recipes,
    items: itemData,
    prices: assemblePrices(ids, cities, priceRows, counts),
    constants,
    cityBonuses,
    staleAfterHours: input.staleAfterHours,
  };
}

/**
 * One CraftData for many roots (the given ids, or the items whose category or subcategory is `category`), keeping
 * the roots that have a variant-0 recipe. Prices (quality 1) are loaded for the roots and their direct resources in
 * `cities` only: enough to evaluate each root with every intermediate bought. A fixed number of queries whatever the
 * number of roots.
 */
export async function loadCraftDataMany(db: Db, input: LoadCraftDataManyInput): Promise<CraftDataMany> {
  const candidates =
    'rootIds' in input
      ? input.rootIds.length
        ? (
            await db
              .select({ id: recipes.itemId })
              .from(recipes)
              .where(and(inArray(recipes.itemId, input.rootIds), eq(recipes.variant, 0)))
          ).map((r) => r.id)
        : []
      : (
          await db
            .selectDistinct({ id: items.itemId })
            .from(items)
            .innerJoin(recipes, and(eq(recipes.itemId, items.itemId), eq(recipes.variant, 0)))
            .where(or(eq(items.category, input.category), eq(items.subcategory, input.category)))
        ).map((r) => r.id);
  const rootIds = [...new Set(candidates)].sort();

  const tree = await loadRecipeTrees(db, rootIds);
  const direct: Record<string, string[]> = {};
  for (const id of rootIds) direct[id] = [...new Set((tree.recipes[id]?.resources ?? []).map((r) => r.itemId))];
  const priced = [...new Set([...rootIds, ...Object.values(direct).flat()])];

  const itemData = await loadItems(db, tree.ids);
  const priceRows = priced.length
    ? await getLatestPrices(
        db,
        { itemIds: priced, cities: input.cities, quality: 1, server: input.server },
        input.staleAfterHours,
        input.now,
      )
    : [];
  const counts = await loadCounts(db, priced, input.server, input.now);
  const { constants, cityBonuses } = await getGameConstants(db, constantsDate(input.now));
  return {
    data: {
      recipes: tree.recipes,
      items: itemData,
      prices: assemblePrices(tree.ids, input.cities, priceRows, counts),
      constants,
      cityBonuses,
      staleAfterHours: input.staleAfterHours,
    },
    rootIds,
    direct,
  };
}
