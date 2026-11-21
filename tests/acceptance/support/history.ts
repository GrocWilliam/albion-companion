// GET /api/prices/history and GET /api/gold of a running app, and seeding price_history / gold_prices with SQL (the
// collector is their only writer in production). Actions and reads only: expected values stay in the tests.
import type { Sql } from './db.ts';

export type HistoryPoint = { ts: string; avgPrice: number; itemCount: number; locationId?: string };
export type GoldPointDto = { ts: string; price: number };
export type ApiResponse<P> = { status: number; body: any; points: P[] };

async function getJson(base: string, path: string, cookie?: string) {
  const headers: Record<string, string> = {};
  if (cookie !== undefined) headers.cookie = cookie;
  const res = await fetch(`${base.replace(/\/$/, '')}${path}`, { headers, signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body, points: Array.isArray(body?.points) ? body.points : [] };
}

/** GET <base>/api/prices/history?<query> (raw query string without `?`), optionally with a cookie header. */
export const getHistory = (base: string, query: string, cookie?: string): Promise<ApiResponse<HistoryPoint>> =>
  getJson(base, `/api/prices/history?${query}`, cookie);

/** GET <base>/api/gold?<query>. */
export const getGold = (base: string, query = '', cookie?: string): Promise<ApiResponse<GoldPointDto>> =>
  getJson(base, `/api/gold?${query}`, cookie);

export type HistoryRow = {
  itemId?: string;
  city: string;
  quality?: number;
  server?: string;
  scale?: number;
  ts: Date;
  avg: number;
  count?: number;
};

/** Inserts one price_history row (defaults: T4_BAG, quality 1, europe, scale 6, count 1). */
export async function seedHistory(sql: Sql, r: HistoryRow): Promise<void> {
  await sql`insert into price_history (item_id, location_id, quality, server, ts, scale, avg_price, item_count)
    values (${r.itemId ?? 'T4_BAG'}, ${r.city}, ${r.quality ?? 1}, ${r.server ?? 'europe'}, ${r.ts}, ${r.scale ?? 6},
      ${r.avg}, ${r.count ?? 1})`;
}

export async function seedGold(sql: Sql, ts: Date, price: number, server = 'europe'): Promise<void> {
  await sql`insert into gold_prices (server, ts, price) values (${server}, ${ts}, ${price})`;
}

export async function clearHistoryAndGold(sql: Sql): Promise<void> {
  await sql`truncate price_history, gold_prices`;
}

/** now rounded down to the second, so ISO strings compare exactly. */
export const nowSeconds = () => new Date(Math.floor(Date.now() / 1000) * 1000);
export const daysAgo = (d: number, now: Date) => new Date(now.getTime() - d * 86_400_000);
export const q = (v: string | Date) => encodeURIComponent(v instanceof Date ? v.toISOString() : v);
