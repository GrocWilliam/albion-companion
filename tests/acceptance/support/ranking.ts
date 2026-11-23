// The craft ranking (GET /api/craft/ranking) over HTTP, rankCrafts() of src/lib/server/crafting/ranking.ts called
// directly with a statement-counting db client, and database setup for a category of craftable items.
// Actions and reads only: the expected values stay in the frozen tests.
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import type { Sql } from './db.ts';
import { ROOT } from './repo.ts';

export type RankingRow = {
  itemId: string;
  name: string;
  profitPerBatch: number | null;
  profitPerUnit: number | null;
  margin: number | null;
  stale: boolean;
  warnings: number;
};
export type RankingReply = { status: number; body: any; items: RankingRow[] };

/** GET <base>/api/craft/ranking with parameters (values URL-encoded) or a raw query string (without `?`). */
export async function getRanking(base: string, query: string | Record<string, string | number>): Promise<RankingReply> {
  const qs =
    typeof query === 'string'
      ? query
      : new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)])).toString();
  const res = await fetch(`${base.replace(/\/$/, '')}/api/craft/ranking?${qs}`, { signal: AbortSignal.timeout(20_000) });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body, items: Array.isArray(body?.items) ? body.items : [] };
}

/** Item ids of a ranking reply, in order. */
export const rankedIds = (r: RankingReply): string[] => r.items.map((i) => i.itemId);

/** The row of one item in a ranking reply (undefined when absent). */
export const rankedRow = (r: RankingReply, itemId: string): RankingRow | undefined =>
  r.items.find((i) => i.itemId === itemId);

/**
 * Inserts `n` craftable items in a new category (category = subcategory = `category`), each crafted from two resources
 * of its own, the first of which has a recipe of its own (a two-level chain, like the bags). Returns the root ids.
 */
export async function seedCraftableCategory(sql: Sql, category: string, n: number): Promise<string[]> {
  const names = (en: string) => sql.json({ en, fr: `${en} (fr)` });
  const search = (en: string) => sql.json({ en: en.toLowerCase(), fr: `${en} (fr)`.toLowerCase() });
  const roots: string[] = [];
  for (let i = 0; i < n; i++) {
    const root = `T4_ZZRANK_${category.toUpperCase()}_${i}`;
    const resA = `${root}_RES_A`;
    const resB = `${root}_RES_B`;
    const raw = `${root}_RAW`;
    for (const [id, cat] of [
      [root, category],
      [resA, 'zz_rank_resources'],
      [resB, 'zz_rank_resources'],
      [raw, 'zz_rank_resources'],
    ] as const) {
      await sql`insert into items (item_id, tier, enchantment, category, subcategory, names, search_names, stats)
        values (${id}, 4, 0, ${cat}, ${cat}, ${names(id)}, ${search(id)}, ${sql.json({ itemvalue: '16' })})`;
    }
    await sql`insert into recipes (item_id, variant, resources, output_count)
      values (${root}, 0, ${sql.json([
        { item_id: resA, count: 8 },
        { item_id: resB, count: 8 },
      ])}, 1)`;
    await sql`insert into recipes (item_id, variant, resources, output_count)
      values (${resA}, 0, ${sql.json([{ item_id: raw, count: 2 }])}, 1)`;
    roots.push(root);
  }
  return roots;
}

export type RankingQuery = {
  category: string;
  craftCity: string;
  sort: 'profit' | 'margin';
  focus: boolean;
  premium: boolean;
  buyStrategy: 'instant' | 'order';
  sellStrategy: 'instant' | 'order';
  lang: 'en' | 'fr';
  limit: number;
  offset: number;
};

/**
 * Runs rankCrafts(db, q, server, now, staleAfterHours) once per query, on a db client whose postgres.js `debug`
 * callback counts the statements sent; returns the statement count and the outcome of each run. A `select 1` is sent
 * first (not counted) so connection setup does not land in the first run's count.
 */
export async function countRankingStatements(
  url: string,
  queries: RankingQuery[],
  server = 'europe',
  staleAfterHours = 6,
): Promise<{ statements: number; outcome: any }[]> {
  const mod: Record<string, any> = await import(`${ROOT}/src/lib/server/crafting/ranking.ts`);
  if (typeof mod.rankCrafts !== 'function') throw new Error('src/lib/server/crafting/ranking.ts does not export rankCrafts()');
  const schema = await import(`${ROOT}/src/lib/server/db/schema.ts`);
  let count = 0;
  const client = postgres(url, { max: 1, onnotice: () => {}, connect_timeout: 10, debug: () => void count++ });
  const db = drizzle(client, { schema });
  try {
    await client`select 1`;
    const out: { statements: number; outcome: any }[] = [];
    for (const q of queries) {
      count = 0;
      const outcome = await mod.rankCrafts(db, q, server, new Date(), staleAfterHours);
      out.push({ statements: count, outcome });
    }
    return out;
  } finally {
    await client.end({ timeout: 5 });
  }
}
