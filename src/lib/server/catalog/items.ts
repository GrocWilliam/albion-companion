// Item search and categories. Functions take the db client first (docs/architecture.md).
import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { normalizeSearch } from '../../text';
import type { Db } from '../db';
import { items, recipes, type LocalizedName } from '../db/schema';

export type ItemSummary = {
  id: string;
  name: string;
  tier: number;
  enchantment: number;
  category: string | null;
  subcategory: string | null;
  icon: string;
};

export type ItemSearch = {
  q?: string;
  tier?: number;
  enchantment?: number;
  category?: string;
  slot?: string;
  craftable?: boolean;
  lang: 'en' | 'fr';
  limit: number;
  offset: number;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, '\\$&');

export async function searchItems(db: Db, p: ItemSearch): Promise<{ items: ItemSummary[]; total: number }> {
  const conds: SQL[] = [];
  const q = p.q?.trim();
  if (q) {
    const pattern = `%${escapeLike(normalizeSearch(q))}%`;
    const idPattern = `${escapeLike(q.toUpperCase())}%`;
    const nameMatch =
      p.lang === 'fr'
        ? sql`(${items.searchNames}->>'fr' LIKE ${pattern} OR ${items.searchNames}->>'en' LIKE ${pattern})`
        : sql`${items.searchNames}->>${p.lang} LIKE ${pattern}`;
    conds.push(sql`(${nameMatch} OR ${items.itemId} ILIKE ${idPattern})`);
  }
  if (p.tier !== undefined) conds.push(eq(items.tier, p.tier));
  if (p.enchantment !== undefined) conds.push(eq(items.enchantment, p.enchantment));
  if (p.category !== undefined) conds.push(eq(items.category, p.category));
  if (p.slot !== undefined) conds.push(sql`${items.stats}->>'slot' = ${p.slot}`);
  if (p.craftable) conds.push(sql`exists (select 1 from ${recipes} where ${recipes.itemId} = ${items.itemId})`);
  const where = conds.length ? and(...conds) : undefined;

  const rows = await db
    .select({
      id: items.itemId,
      name: sql<string>`coalesce(${items.names}->>${p.lang}, ${items.names}->>'en')`,
      tier: items.tier,
      enchantment: items.enchantment,
      category: items.category,
      subcategory: items.subcategory,
    })
    .from(items)
    .where(where)
    .orderBy(asc(items.itemId))
    .limit(p.limit)
    .offset(p.offset);
  const [count] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(items)
    .where(where);
  return {
    items: rows.map((r) => ({ ...r, icon: `https://render.albiononline.com/v1/item/${r.id}.png` })),
    total: count?.n ?? 0,
  };
}

/** Display name per known id (fr falls back to en); unknown ids are omitted. One query, none for an empty list. */
export async function getItemNames(db: Db, ids: string[], lang: 'en' | 'fr'): Promise<Record<string, string>> {
  if (ids.length === 0) return {};
  const rows = await db
    .select({ id: items.itemId, name: sql<string>`coalesce(${items.names}->>${lang}, ${items.names}->>'en')` })
    .from(items)
    .where(inArray(items.itemId, ids));
  return Object.fromEntries(rows.map((r) => [r.id, r.name]));
}

export async function listCategories(db: Db): Promise<{ category: string; subcategories: string[] }[]> {
  const rows = await db
    .selectDistinct({ category: items.category, subcategory: items.subcategory })
    .from(items)
    .orderBy(asc(items.category), asc(items.subcategory));
  const out = new Map<string, string[]>();
  for (const r of rows) {
    if (r.category === null) continue;
    const subs = out.get(r.category) ?? [];
    if (r.subcategory !== null) subs.push(r.subcategory);
    out.set(r.category, subs);
  }
  return [...out].map(([category, subcategories]) => ({ category, subcategories }));
}

export type ItemSheet = {
  id: string;
  name: string;
  names: LocalizedName;
  tier: number;
  enchantment: number;
  category: string | null;
  subcategory: string | null;
  icon: string;
  stats: Record<string, unknown>;
  recipes: { variant: number; outputCount: number; resources: { id: string; name: string; count: number }[] }[];
};

export async function getItem(db: Db, id: string, lang: 'en' | 'fr'): Promise<ItemSheet | null> {
  const [item] = await db
    .select({
      id: items.itemId,
      name: sql<string>`coalesce(${items.names}->>${lang}, ${items.names}->>'en')`,
      names: items.names,
      tier: items.tier,
      enchantment: items.enchantment,
      category: items.category,
      subcategory: items.subcategory,
      stats: items.stats,
    })
    .from(items)
    .where(eq(items.itemId, id));
  if (!item) return null;
  const rows = await db.select().from(recipes).where(eq(recipes.itemId, id)).orderBy(asc(recipes.variant));
  const ids = [...new Set(rows.flatMap((r) => r.resources.map((x) => x.item_id)))];
  const names = new Map<string, string>();
  if (ids.length) {
    const found = await db
      .select({ id: items.itemId, name: sql<string>`coalesce(${items.names}->>${lang}, ${items.names}->>'en')` })
      .from(items)
      .where(inArray(items.itemId, ids));
    for (const f of found) names.set(f.id, f.name);
  }
  return {
    ...item,
    icon: `https://render.albiononline.com/v1/item/${item.id}.png`,
    recipes: rows.map((r) => ({
      variant: r.variant,
      outputCount: r.outputCount,
      resources: r.resources.map((x) => ({ id: x.item_id, name: names.get(x.item_id) ?? x.item_id, count: x.count })),
    })),
  };
}
