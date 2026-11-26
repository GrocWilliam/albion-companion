// The craft calculator over HTTP (POST /api/craft/evaluate), its database setup, and getGameConstants(db, onDate)
// of src/lib/server/crafting/constants.ts. Actions and reads only: the expected values stay in the frozen tests.
import { insertRow, type Sql } from './db.ts';
import { ROOT } from './repo.ts';

export type EvaluateReply = { status: number; text: string; body: any; cacheControl: string | null };

/** POST <base>/api/craft/evaluate with a JSON body (a string is sent as is, e.g. malformed JSON). */
export async function evaluateCraftOverHttp(base: string, body: unknown): Promise<EvaluateReply> {
  const res = await fetch(`${base.replace(/\/$/, '')}/api/craft/evaluate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, text, body: parsed, cacheControl: res.headers.get('cache-control') };
}

export type TreeNode = { itemId: string; mode: string; quantity: number; price?: { value: number | null; city: string; date: string | null }; children: TreeNode[] };

/** The direct child of the result's root node with that item id (undefined when absent). */
export const treeChild = (result: any, itemId: string): TreeNode | undefined =>
  (result?.tree?.children as TreeNode[] | undefined)?.find((c) => c.itemId === itemId);

/** Every item id of the result's tree (root included), without duplicates, sorted. */
export function treeItemIds(result: any): string[] {
  const ids = new Set<string>();
  const walk = (n: TreeNode | undefined) => {
    if (!n) return;
    ids.add(n.itemId);
    for (const c of n.children ?? []) walk(c);
  };
  walk(result?.tree);
  return [...ids].sort();
}

/** Empties the market tables a craft evaluation reads or writes: price_snapshots, price_history and watchlist. */
export async function clearMarket(sql: Sql): Promise<void> {
  await sql`truncate price_snapshots, price_history, watchlist`;
}

/** The value of one game constant (the row with the latest effective_from). */
export async function constantValue(sql: Sql, key: string): Promise<number> {
  const rows = await sql`select value::float8 as v from game_constants where key = ${key} order by effective_from desc limit 1`;
  if (!rows.length) throw new Error(`game_constants has no ${key}`);
  return rows[0].v as number;
}

/** The latest effective_from (YYYY-MM-DD) among the game_constants rows that are not city bonuses. */
export async function latestConstantDate(sql: Sql): Promise<string | undefined> {
  const rows = await sql`select to_char(max(effective_from), 'YYYY-MM-DD') as d from game_constants where key not like 'city_bonus:%'`;
  return (rows[0]?.d as string | null) ?? undefined;
}

/** Adds one game_constants row. */
export async function addConstant(sql: Sql, key: string, value: number, effectiveFrom: string): Promise<void> {
  const r = await insertRow(sql, 'game_constants', { key, value, effective_from: effectiveFrom, source: 'acceptance' });
  if (!r.ok) throw new Error(`inserting game_constants ${key}@${effectiveFrom} failed: ${r.message}`);
}

/** Empties game_constants. */
export async function clearConstants(sql: Sql): Promise<void> {
  await sql`delete from game_constants`;
}

/** getGameConstants(db, onDate) of src/lib/server/crafting/constants.ts on the database at `url`. */
export async function gameConstantsOn(url: string, onDate: string): Promise<any> {
  const { createDb } = await import(`${ROOT}/src/lib/server/db/index.ts`);
  const mod: Record<string, any> = await import(`${ROOT}/src/lib/server/crafting/constants.ts`);
  if (typeof mod.getGameConstants !== 'function') {
    throw new Error('src/lib/server/crafting/constants.ts does not export getGameConstants()');
  }
  const db = createDb(url);
  try {
    return await mod.getGameConstants(db, onDate);
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
