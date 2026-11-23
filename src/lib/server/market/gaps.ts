// City price gaps: where to buy an item (cheapest sell order) and where to resell it (best buy order).
import { eq, or } from 'drizzle-orm';
import { round2 } from '../../calc/craft';
import { isStale } from '../../age';
import { config } from '../config';
import { ttlCache } from '../cache';
import type { Db } from '../db';
import { items } from '../db/schema';
import { getItemNames } from '../catalog/items';
import { getGameConstants } from '../shell/constants';
import { LOCATIONS } from '../../../../importer/locations';
import { getLatestPrices } from './prices';
import type { GapsQuery } from './query';

export type GapRow = {
  itemId: string;
  name: string;
  buyCity: string;
  buyPrice: number;
  buyDate: string | null;
  sellCity: string;
  sellPrice: number;
  sellDate: string | null;
  margin: number;
  marginPct: number;
  stale: boolean;
};
export type GapsResult = { ok: true; items: GapRow[]; total: number } | { ok: false; code: 'constants_missing' };

const cache = ttlCache<GapRow[]>(config.PRICE_CACHE_SECONDS * 1000, 200);

async function computeGaps(
  db: Db,
  q: GapsQuery,
  server: string,
  now: Date,
  staleAfterHours: number,
): Promise<GapRow[] | null> {
  const taxKey = q.premium ? 'market_tax_premium' : 'market_tax_standard';
  const { constants } = await getGameConstants(db, now.toISOString().slice(0, 10));
  const tax = constants[taxKey]?.value;
  if (tax === undefined) return null;

  const ids =
    q.item !== undefined
      ? [q.item]
      : (
          await db
            .select({ id: items.itemId })
            .from(items)
            .where(or(eq(items.category, q.category!), eq(items.subcategory, q.category!)))
        ).map((r) => r.id);
  if (ids.length === 0) return [];

  const prices = await getLatestPrices(
    db,
    { itemIds: ids, cities: LOCATIONS.map((l) => l.locationId), quality: q.quality, server },
    staleAfterHours,
    now,
  );
  const crafting = new Set(LOCATIONS.filter((l) => l.isCraftingCity).map((l) => l.locationId));
  type Best = { city: string; price: number; date: string | null };
  const buys = new Map<string, Best>();
  const sells = new Map<string, Best>();
  for (const p of prices) {
    if (p.sellPriceMin !== null && crafting.has(p.locationId)) {
      const b = buys.get(p.itemId);
      if (!b || p.sellPriceMin < b.price)
        buys.set(p.itemId, { city: p.locationId, price: p.sellPriceMin, date: p.sellPriceMinDate });
    }
    if (p.buyPriceMax !== null) {
      const s = sells.get(p.itemId);
      if (!s || p.buyPriceMax > s.price)
        sells.set(p.itemId, { city: p.locationId, price: p.buyPriceMax, date: p.buyPriceMaxDate });
    }
  }
  const rows: Omit<GapRow, 'name'>[] = [];
  for (const [itemId, buy] of buys) {
    const sell = sells.get(itemId);
    if (!sell) continue;
    const margin = round2(round2(sell.price * (1 - tax)) - buy.price);
    if (!(margin > 0)) continue;
    rows.push({
      itemId,
      buyCity: buy.city,
      buyPrice: buy.price,
      buyDate: buy.date,
      sellCity: sell.city,
      sellPrice: sell.price,
      sellDate: sell.date,
      margin,
      marginPct: round2((margin / buy.price) * 100),
      stale: isStale(buy.date, staleAfterHours, now) || isStale(sell.date, staleAfterHours, now),
    });
  }
  rows.sort((a, b) => b.margin - a.margin || (a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0));
  const names = await getItemNames(
    db,
    rows.map((r) => r.itemId),
    q.lang,
  );
  return rows.map((r) => ({ ...r, name: names[r.itemId] ?? r.itemId }));
}

export async function getPriceGaps(
  db: Db,
  q: GapsQuery,
  server: string,
  now: Date,
  staleAfterHours: number,
): Promise<GapsResult> {
  const key = JSON.stringify([q.item ?? null, q.category ?? null, q.quality, q.premium, server, q.lang]);
  let all = cache.get(key);
  if (!all) {
    const computed = await computeGaps(db, q, server, now, staleAfterHours);
    if (computed === null) return { ok: false, code: 'constants_missing' };
    all = computed;
    cache.set(key, all);
  }
  return { ok: true, items: all.slice(q.offset, q.offset + q.limit), total: all.length };
}
