import { sql } from 'drizzle-orm';
import type { Db } from '../db';

export type HistoryPoint = { ts: string; avgPrice: number | null; itemCount: number | null; locationId?: string };

export type HistoryRequest = {
  itemId: string;
  city?: string;
  quality: number;
  scale: number;
  from: Date;
  to: Date;
  server: string;
};

/** Collector-written history rows for one item, ordered by ts then location id. */
export async function getHistory(db: Db, req: HistoryRequest): Promise<HistoryPoint[]> {
  const rows = (await db.execute(sql`
    select ts, location_id, avg_price, item_count
    from price_history
    where item_id = ${req.itemId} and quality = ${req.quality} and scale = ${req.scale} and server = ${req.server}
      and ts >= ${req.from.toISOString()} and ts <= ${req.to.toISOString()}
      ${req.city ? sql`and location_id = ${req.city}` : sql``}
    order by ts, location_id
  `)) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({
    ts: new Date(r.ts as string | Date).toISOString(),
    avgPrice: r.avg_price == null ? null : Number(r.avg_price),
    itemCount: r.item_count == null ? null : Number(r.item_count),
    ...(req.city ? {} : { locationId: r.location_id as string }),
  }));
}
