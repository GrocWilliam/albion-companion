// The watchlist decides what the collector fetches. The web app writes only this table.
import { eq, inArray, sql } from 'drizzle-orm';
import { LOCATIONS } from '../../../../importer/locations';
import type { Db } from '../db';
import { items, watchlist } from '../db/schema';

export type Priority = 'high' | 'normal' | 'low';
export type WatchedItem = { itemId: string; name: string; priority: Priority; locations: string[] };

const RANK: Record<Priority, number> = { high: 3, normal: 2, low: 1 };

export async function getWatchlist(db: Db, lang: 'en' | 'fr'): Promise<WatchedItem[]> {
  const rows = await db
    .select({
      itemId: watchlist.itemId,
      name: sql<string>`coalesce(${items.names}->>${lang}, ${items.names}->>'en', ${items.itemId})`,
      priority: watchlist.priority,
      locationId: watchlist.locationId,
    })
    .from(watchlist)
    .innerJoin(items, eq(items.itemId, watchlist.itemId));
  const byItem = new Map<string, WatchedItem>();
  for (const r of rows) {
    const cur = byItem.get(r.itemId);
    if (!cur) {
      byItem.set(r.itemId, { itemId: r.itemId, name: r.name, priority: r.priority, locations: [r.locationId] });
    } else {
      cur.locations.push(r.locationId);
      if (RANK[r.priority] > RANK[cur.priority]) cur.priority = r.priority;
    }
  }
  const out = [...byItem.values()];
  for (const w of out) w.locations.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return out.sort((a, b) => a.name.localeCompare(b.name, lang) || (a.itemId < b.itemId ? -1 : 1));
}

export async function isWatched(db: Db, itemId: string): Promise<boolean> {
  const rows = await db.select({ id: watchlist.itemId }).from(watchlist).where(eq(watchlist.itemId, itemId)).limit(1);
  return rows.length > 0;
}

export async function updateWatchlist(
  db: Db,
  p: { add?: { itemId: string; priority?: Priority }[]; remove?: string[] },
): Promise<{ ok: true } | { ok: false; code: 'unknown_item'; ids: string[] }> {
  const add = new Map<string, Priority>();
  for (const a of p.add ?? []) {
    const prev = add.get(a.itemId);
    const pr = a.priority ?? 'normal';
    if (!prev || RANK[pr] > RANK[prev]) add.set(a.itemId, pr);
  }
  const remove = p.remove ?? [];
  return db.transaction(async (tx) => {
    const ids = [...add.keys()];
    if (ids.length) {
      const known = new Set(
        (await tx.select({ id: items.itemId }).from(items).where(inArray(items.itemId, ids))).map((r) => r.id),
      );
      const unknown = ids.filter((id) => !known.has(id));
      if (unknown.length) return { ok: false as const, code: 'unknown_item' as const, ids: unknown };
      const locs = LOCATIONS.map((l) => l.locationId);
      const values = ids.flatMap((itemId) =>
        locs.map((locationId) => ({ itemId, locationId, priority: add.get(itemId)! })),
      );
      await tx
        .insert(watchlist)
        .values(values)
        .onConflictDoUpdate({
          target: [watchlist.itemId, watchlist.locationId],
          set: {
            priority: sql`case when ${sql.raw('excluded.priority')} = 'high' or ${watchlist.priority} = 'high' then 'high'
              when ${sql.raw('excluded.priority')} = 'normal' or ${watchlist.priority} = 'normal' then 'normal' else 'low' end`,
          },
        });
    }
    if (remove.length) await tx.delete(watchlist).where(inArray(watchlist.itemId, remove));
    return { ok: true as const };
  });
}

/**
 * Watches each known id in the 8 locations with priority `normal`; existing rows are left untouched
 * (`on conflict do nothing`), so a priority is never lowered or raised. Unknown ids are skipped.
 */
export async function watchMissing(db: Db, itemIds: string[]): Promise<void> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return;
  // One statement: known ids only (the select skips unknown ones), every location, existing rows untouched.
  await db.execute(sql`
    insert into watchlist (item_id, location_id, priority)
    select i.item_id, l.location_id, 'normal'
    from items i
    cross join (values ${sql.join(
      LOCATIONS.map((l) => sql`(${l.locationId}::text)`),
      sql`, `,
    )}) as l(location_id)
    where i.item_id in (${sql.join(
      ids.map((id) => sql`${id}`),
      sql`, `,
    )})
    on conflict do nothing
  `);
}
