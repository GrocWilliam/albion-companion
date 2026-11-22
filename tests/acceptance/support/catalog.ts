// Item search over HTTP (GET /api/items) and the catalog functions. Actions and reads only.
import { baseUrl } from './app.ts';
import type { Sql } from './db.ts';

export type ItemSummary = {
  id: string;
  name: string;
  tier: number;
  enchantment: number;
  category: string | null;
  subcategory: string | null;
  icon: string;
};
export type SearchResult = { status: number; body: any };

/** GET /api/items with the given raw query string (without `?`). */
export async function searchItemsRaw(query = ''): Promise<SearchResult> {
  const res = await fetch(`${baseUrl()}/api/items${query ? '?' + query : ''}`, { signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body };
}

/** GET /api/items with parameters (values are URL-encoded). */
export const searchItems = (params: Record<string, string | number> = {}) =>
  searchItemsRaw(new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString());

export const idsOf = (r: SearchResult): string[] => (r.body?.items ?? []).map((i: ItemSummary) => i.id);
export const itemOf = (r: SearchResult, id: string): ItemSummary | undefined =>
  (r.body?.items ?? []).find((i: ItemSummary) => i.id === id);

export const itemsRowCount = async (sql: Sql) => (await sql`select count(*)::int as n from items`)[0].n as number;
export const categoryOf = async (sql: Sql, id: string) =>
  (await sql`select category, subcategory from items where item_id = ${id}`)[0] as
    | { category: string | null; subcategory: string | null }
    | undefined;

/** Inserts an item whose French name is null. */
export async function insertItemWithoutFrench(sql: Sql, id: string, english: string): Promise<void> {
  await sql`insert into items (item_id, tier, enchantment, category, subcategory, names, search_names)
    values (${id}, 4, 0, 'zz_test', 'zz_test_sub', ${sql.json({ en: english, fr: null })}, ${sql.json({ en: english.toLowerCase(), fr: '' })})`;
}
export const deleteItem = async (sql: Sql, id: string) => {
  await sql`delete from items where item_id = ${id}`;
};

/** listCategories(db) from the catalog module, on the database at `url`. */
export async function listCategoriesOf(url: string): Promise<{ category: string; subcategories: string[] }[]> {
  const { createDb } = await import('../../../src/lib/server/db/index.ts');
  const { listCategories } = await import('../../../src/lib/server/catalog/items.ts');
  return (await listCategories(createDb(url))) as { category: string; subcategories: string[] }[];
}

/** GET /api/items/:id with an optional raw query string (the id is URL-encoded). */
export async function getItemSheet(id: string, query = ''): Promise<SearchResult> {
  const res = await fetch(`${baseUrl()}/api/items/${encodeURIComponent(id)}${query ? '?' + query : ''}`, {
    signal: AbortSignal.timeout(10_000),
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body };
}

/** An imported item that has no recipe row, or undefined. */
export async function itemWithoutRecipe(sql: Sql): Promise<string | undefined> {
  const rows = await sql`select item_id from items i where not exists (select 1 from recipes r where r.item_id = i.item_id)
    order by item_id limit 1`;
  return rows[0]?.item_id as string | undefined;
}

/** Sorted ids of the items that have at least one recipe row (read straight from the tables). */
export async function itemIdsWithRecipe(sql: Sql): Promise<string[]> {
  const rows = await sql`select i.item_id from items i
    where exists (select 1 from recipes r where r.item_id = i.item_id) order by i.item_id`;
  return rows.map((r) => r.item_id as string);
}

/** The first `limit` item ids of the items table, in id order (no filter). */
export async function itemIdsInOrder(sql: Sql, limit: number): Promise<string[]> {
  const rows = await sql`select item_id from items order by item_id limit ${limit}`;
  return rows.map((r) => r.item_id as string);
}

/** The stored `names` of an item (en and fr, fr null when absent), or undefined when the item does not exist. */
export async function storedNames(sql: Sql, id: string): Promise<{ en: string; fr: string | null } | undefined> {
  const rows = await sql<{ names: { en: string; fr: string | null } }[]>`select names from items where item_id = ${id}`;
  return rows[0]?.names;
}

/** getItemNames(db, ids, lang) from the catalog module, on the database at `url`. */
export async function getItemNamesOf(url: string, ids: string[], lang: 'en' | 'fr'): Promise<Record<string, string>> {
  const { createDb } = await import('../../../src/lib/server/db/index.ts');
  const mod: Record<string, any> = await import('../../../src/lib/server/catalog/items.ts');
  if (typeof mod.getItemNames !== 'function') {
    throw new Error('src/lib/server/catalog/items.ts does not export getItemNames()');
  }
  const db = createDb(url);
  try {
    return (await mod.getItemNames(db, ids, lang)) as Record<string, string>;
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
