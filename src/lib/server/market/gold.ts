import { sql } from 'drizzle-orm';
import type { Db } from '../db';

export type GoldPoint = { ts: string; price: number };

export async function getGold(db: Db, req: { from: Date; to: Date; server: string }): Promise<GoldPoint[]> {
  const rows = (await db.execute(sql`
    select ts, price from gold_prices
    where server = ${req.server} and ts >= ${req.from.toISOString()} and ts <= ${req.to.toISOString()}
    order by ts
  `)) as unknown as Record<string, unknown>[];
  return rows.map((r) => ({ ts: new Date(r.ts as string | Date).toISOString(), price: Number(r.price) }));
}
