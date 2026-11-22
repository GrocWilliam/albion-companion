// The watchlist API (GET/PUT /api/watchlist), over HTTP, and SQL reads of the `watchlist` table.
// Actions and reads only: the expected values stay in the frozen tests.
import type { Sql } from './db.ts';

export type WatchedItem = { itemId: string; name: string; priority: string; locations: string[] };
export type WatchlistReply = { status: number; body: any };

const clean = (base: string) => base.replace(/\/$/, '');

/** GET /api/watchlist on the app at `base`, with an optional raw query string (`lang=fr`). */
export async function getWatchlist(base: string, query = ''): Promise<WatchlistReply> {
  const res = await fetch(`${clean(base)}/api/watchlist${query ? `?${query}` : ''}`);
  return { status: res.status, body: await res.json().catch(() => null) };
}

/** PUT /api/watchlist with a JSON body (or a raw string sent as is). */
export async function putWatchlist(base: string, body: unknown, query = ''): Promise<WatchlistReply> {
  const res = await fetch(`${clean(base)}/api/watchlist${query ? `?${query}` : ''}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

export const addItems = (base: string, ...ids: string[]) => putWatchlist(base, { add: ids.map((itemId) => ({ itemId })) });
export const addItem = (base: string, itemId: string, priority?: string) =>
  putWatchlist(base, { add: [priority === undefined ? { itemId } : { itemId, priority }] });
export const removeItems = (base: string, ...ids: string[]) => putWatchlist(base, { remove: ids });

export const findWatched = (reply: WatchlistReply, itemId: string): WatchedItem | undefined =>
  (reply.body?.items as WatchedItem[] | undefined)?.find((i) => i.itemId === itemId);

/** Empties the watchlist table. */
export async function clearWatchlist(sql: Sql): Promise<void> {
  await sql`truncate watchlist`;
}

/** Rows of the watchlist table for an item. */
export async function watchlistRows(sql: Sql, itemId: string): Promise<{ locationId: string; priority: string }[]> {
  const rows = await sql`select location_id, priority from watchlist where item_id = ${itemId} order by location_id`;
  return rows.map((r) => ({ locationId: r.location_id as string, priority: r.priority as string }));
}

export async function watchlistTotal(sql: Sql): Promise<number> {
  return (await sql`select count(*)::int as n from watchlist`)[0].n as number;
}

export async function locationIdsOf(sql: Sql): Promise<string[]> {
  return (await sql`select location_id from locations order by location_id`).map((r) => r.location_id as string);
}

/** Row counts of the tables the web app must never write. */
export async function priceTableCounts(sql: Sql): Promise<number[]> {
  const out: number[] = [];
  for (const t of ['price_snapshots', 'price_history', 'gold_prices']) {
    out.push((await sql`select count(*)::int as n from ${sql(t)}`)[0].n as number);
  }
  return out;
}

/** Puts `itemId` in the watchlist table directly (all locations) with a priority. */
export async function seedWatched(sql: Sql, itemId: string, priority: 'high' | 'normal' | 'low') {
  await sql`insert into watchlist (item_id, location_id, priority)
    select ${itemId}, location_id, ${priority} from locations on conflict do nothing`;
}

/** Puts `itemId` in the watchlist table directly for one location only, with a priority. */
export async function seedWatchedIn(sql: Sql, itemId: string, locationId: string, priority: 'high' | 'normal' | 'low') {
  await sql`insert into watchlist (item_id, location_id, priority) values (${itemId}, ${locationId}, ${priority})`;
}
