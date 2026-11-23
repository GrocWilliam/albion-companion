// #105: the story's shared "given": quality-1 europe Martlock prices, 1 hour old, for T4_BAG, T5_BAG, T6_BAG and
// their resources (T<n>_CLOTH, T<n>_LEATHER); nothing for T7_BAG and T8_BAG. With the fixture's constants
// (8% tax, 36.7% Martlock bags return rate, station fees 115.2 / 230.4 / 460.8), POST /api/craft/evaluate in Martlock
// gives profits of about 300 (T4, margin ~2.9%), 100 (T5, margin ~8%) and -47.6 (T6, margin ~-3.2%): the margin
// order (T5, T4, T6) differs from the profit order (T4, T5, T6).
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';

export const BAGS = ['T4_BAG', 'T5_BAG', 'T6_BAG', 'T7_BAG', 'T8_BAG'];
export const PRICED = ['T4_BAG', 'T5_BAG', 'T6_BAG'];
export const UNPRICED = ['T7_BAG', 'T8_BAG'];

/** A date `h` hours ago, rounded down to the second. */
export const ago = (h: number) => new Date(Math.floor(hoursAgo(h).getTime() / 1000) * 1000);

const PRICES: { tier: number; resource: number; bagBuy: number; bagSell: number }[] = [
  { tier: 4, resource: 1000, bagBuy: 11460, bagSell: 12000 },
  { tier: 5, resource: 100, bagBuy: 1460, bagSell: 1550 },
  { tier: 6, resource: 100, bagBuy: 1550, bagSell: 1600 },
];

/** Replaces price_snapshots with the story's Martlock prices (both order sides, so every strategy has a price). */
export async function seedBagPrices(sql: Sql): Promise<void> {
  await clearSnapshots(sql);
  const t = ago(1);
  for (const p of PRICES) {
    for (const r of ['CLOTH', 'LEATHER']) {
      await seedSnapshot(sql, {
        itemId: `T${p.tier}_${r}`,
        city: 'Martlock',
        sell: p.resource,
        sellDate: t,
        buy: Math.round(p.resource * 0.9),
        buyDate: t,
        fetchedAt: t,
      });
    }
    await seedSnapshot(sql, {
      itemId: `T${p.tier}_BAG`,
      city: 'Martlock',
      sell: p.bagSell,
      sellDate: t,
      buy: p.bagBuy,
      buyDate: t,
      fetchedAt: t,
    });
  }
}

/** Connects to the database in env var `dbVar`, imports the fixture dumps into it and seeds the bag prices. */
export async function openImportedDb(dbVar: string): Promise<Sql> {
  const url = process.env[dbVar];
  if (!url) throw new Error(`${dbVar} is not set: run.sh could not start the test database`);
  const sql = connect(url);
  const imp = await makeImport(url);
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  if (imp.code !== 0) throw new Error('make import failed');
  await sql`truncate price_history, watchlist`;
  await seedBagPrices(sql);
  return sql;
}

/** The base URL in env var `name`, or an error saying the app did not start. */
export function appUrl(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set: the app did not start (see run.sh output)`);
  return v;
}

/** `ids` sorted by their stored English (or French) name, then id. */
export async function byName(sql: Sql, ids: string[], lang: 'en' | 'fr' = 'en'): Promise<string[]> {
  const rows = await sql`select item_id, names from items where item_id in ${sql(ids)}`;
  const name = new Map(rows.map((r) => [r.item_id as string, (r.names[lang] ?? r.names.en) as string]));
  return [...ids].sort((a, b) => {
    const x = name.get(a) ?? '';
    const y = name.get(b) ?? '';
    return x < y ? -1 : x > y ? 1 : a < b ? -1 : a > b ? 1 : 0;
  });
}
