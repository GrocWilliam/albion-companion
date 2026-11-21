// GET /api/prices of a running app, and seeding price_snapshots with SQL (the collector is the only writer in
// production; tests stand in for one collector pass). Actions and reads only: expected values stay in the tests.
import type { Sql } from './db.ts';

export const CITIES = [
  'Black Market',
  'Bridgewatch',
  'Brecilien',
  'Caerleon',
  'Fort Sterling',
  'Lymhurst',
  'Martlock',
  'Thetford',
];

export type PriceEntry = {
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
export type PricesResponse = { status: number; body: any; entries: PriceEntry[] };

/** Requests GET <base>/api/prices?<query> (query = raw query string without `?`), optionally with a cookie header. */
export async function getPrices(base: string, query: string, cookie?: string): Promise<PricesResponse> {
  const headers: Record<string, string> = {};
  if (cookie !== undefined) headers.cookie = cookie;
  const res = await fetch(`${base.replace(/\/$/, '')}/api/prices?${query}`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body, entries: Array.isArray(body?.items) ? body.items : [] };
}

/** The entry for one city of a response (undefined when absent). */
export const entryFor = (r: PricesResponse, city: string, itemId?: string) =>
  r.entries.find((e) => e.locationId === city && (itemId === undefined || e.itemId === itemId));

export type Snapshot = {
  itemId?: string;
  city: string;
  quality?: number;
  server?: string;
  sell?: number | null;
  sellDate?: Date | null;
  buy?: number | null;
  buyDate?: Date | null;
  fetchedAt?: Date;
};

/** Inserts one price_snapshots row (defaults: T4_BAG, quality 1, europe, fetched now, no prices). */
export async function seedSnapshot(sql: Sql, s: Snapshot): Promise<void> {
  await sql`insert into price_snapshots
    (item_id, location_id, quality, server, sell_price_min, sell_price_min_date, buy_price_max, buy_price_max_date, fetched_at)
    values (${s.itemId ?? 'T4_BAG'}, ${s.city}, ${s.quality ?? 1}, ${s.server ?? 'europe'}, ${s.sell ?? null},
      ${s.sellDate ?? null}, ${s.buy ?? null}, ${s.buyDate ?? null}, ${s.fetchedAt ?? new Date()})`;
}

export async function clearSnapshots(sql: Sql): Promise<void> {
  await sql`delete from price_snapshots`;
}

export async function clearDataRuns(sql: Sql): Promise<void> {
  await sql`delete from data_runs`;
}

export const hoursAgo = (h: number, now = Date.now()) => new Date(now - h * 3_600_000);

/** A comma-separated list of `n` item ids (T4_BAG first). */
export const manyItemIds = (n: number) => ['T4_BAG', ...Array.from({ length: n - 1 }, (_, i) => `T4_NOPE${i}`)].join(',');
