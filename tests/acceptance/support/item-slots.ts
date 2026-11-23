// Typed build data stored on imported items (`items.stats`) and the slot filter of GET /api/items. Reads only.
import type { Sql } from './db.ts';

export type ItemStats = Record<string, any>;

/** `items.stats` of an item (undefined when the item is not in the database). */
export async function statsOfItem(sql: Sql, id: string): Promise<ItemStats | undefined> {
  return (await sql`select stats from items where item_id = ${id}`)[0]?.stats as ItemStats | undefined;
}

/** Every item's id and stats. */
export async function allStats(sql: Sql): Promise<{ id: string; stats: ItemStats }[]> {
  const rows = await sql`select item_id, stats from items order by item_id`;
  return rows.map((r) => ({ id: r.item_id as string, stats: r.stats as ItemStats }));
}

/** The `items` table (ids and stats) serialized, ordered by id. */
export async function itemsSnapshot(sql: Sql): Promise<string> {
  return JSON.stringify(await allStats(sql));
}

/** Number of rows whose `stats->>'slot'` is `slot`. */
export async function countInSlot(sql: Sql, slot: string): Promise<number> {
  return (await sql`select count(*)::int as n from items where stats->>'slot' = ${slot}`)[0].n as number;
}

/** Ids of the rows whose `stats->>'slot'` is `slot`. */
export async function idsInSlot(sql: Sql, slot: string): Promise<string[]> {
  return (await sql`select item_id from items where stats->>'slot' = ${slot}`).map((r) => r.item_id as string);
}
