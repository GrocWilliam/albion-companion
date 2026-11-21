import { sql } from 'drizzle-orm';
import { config } from '../config';
import type { Db } from '../db';
import { ttlCache } from '../cache';
import { isStale } from '../../age';

export type PriceRow = {
  itemId: string;
  locationId: string;
  quality: number;
  sellPriceMin: number | null;
  sellPriceMinDate: string | null;
  buyPriceMax: number | null;
  buyPriceMaxDate: string | null;
  fetchedAt: string | null;
  stale: boolean;
};

export type PriceRequest = { itemIds: string[]; cities: string[]; quality: number; server: string };

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString());
const byCode = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Latest snapshot per item × city (null values + stale when none), ordered by item id then location id. */
export async function getLatestPrices(
  db: Db,
  req: PriceRequest,
  staleAfterHours: number,
  now: Date,
): Promise<PriceRow[]> {
  const itemIds = [...new Set(req.itemIds)].sort(byCode);
  const cities = [...new Set(req.cities)].sort(byCode);
  const rows = (await db.execute(sql`
    select distinct on (item_id, location_id, quality)
      item_id, location_id, quality, sell_price_min, sell_price_min_date, buy_price_max, buy_price_max_date, fetched_at
    from price_snapshots
    where server = ${req.server} and quality = ${req.quality}
      and item_id in (${sql.join(
        itemIds.map((i) => sql`${i}`),
        sql`, `,
      )})
      and location_id in (${sql.join(
        cities.map((c) => sql`${c}`),
        sql`, `,
      )})
    order by item_id, location_id, quality, fetched_at desc
  `)) as unknown as Record<string, unknown>[];
  const found = new Map(rows.map((r) => [`${r.item_id}\u0000${r.location_id}`, r]));
  return itemIds.flatMap((itemId) =>
    cities.map((locationId) => {
      const r = found.get(`${itemId}\u0000${locationId}`);
      const sellDate = iso(r?.sell_price_min_date);
      const buyDate = iso(r?.buy_price_max_date);
      const newest = sellDate && buyDate ? (sellDate > buyDate ? sellDate : buyDate) : (sellDate ?? buyDate);
      return {
        itemId,
        locationId,
        quality: req.quality,
        sellPriceMin: r?.sell_price_min == null ? null : Number(r.sell_price_min),
        sellPriceMinDate: sellDate,
        buyPriceMax: r?.buy_price_max == null ? null : Number(r.buy_price_max),
        buyPriceMaxDate: buyDate,
        fetchedAt: iso(r?.fetched_at),
        stale: isStale(newest, staleAfterHours, now),
      };
    }),
  );
}

const cache = ttlCache<PriceRow[]>(config.PRICE_CACHE_SECONDS * 1000, 500);

/** `getLatestPrices` behind a process-local cache (TTL PRICE_CACHE_SECONDS). */
export async function getLatestPricesCached(db: Db, req: PriceRequest, staleAfterHours: number, now: Date) {
  const key = JSON.stringify([[...req.itemIds].sort(), [...req.cities].sort(), req.quality, req.server]);
  const hit = cache.get(key);
  if (hit) return hit;
  const rows = await getLatestPrices(db, req, staleAfterHours, now);
  cache.set(key, rows);
  return rows;
}
