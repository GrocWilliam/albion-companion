// #103: GET /api/prices/gaps. APP_URL runs with PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6 on GAPS_DB_URL.
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { storedNames } from '../support/catalog.ts';
import { connect, type Sql } from '../support/db.ts';
import { getGaps } from '../support/gaps.ts';
import { makeImport } from '../support/importer.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';

const url = process.env.GAPS_DB_URL ?? '';
const app = () => {
  const a = process.env.APP_URL;
  if (!a) throw new Error('APP_URL is not set: the app did not start (see run.sh output)');
  return a;
};
let sql: Sql;
const T = hoursAgo(1);

beforeAll(async () => {
  if (!url) throw new Error('GAPS_DB_URL is not set');
  sql = connect(url);
  const imp = await makeImport(url);
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearSnapshots(sql);
});

/** Martlock sells at 1000, Caerleon buys at 1300; other cities are worse on both sides. */
async function seedBase(item = 'T4_BAG', quality = 1, sellDate = T) {
  await seedSnapshot(sql, { itemId: item, city: 'Martlock', quality, sell: 1000, sellDate });
  await seedSnapshot(sql, { itemId: item, city: 'Caerleon', quality, buy: 1300, buyDate: T, sell: 1500, sellDate: T });
  await seedSnapshot(sql, { itemId: item, city: 'Lymhurst', quality, sell: 1200, sellDate: T, buy: 1100, buyDate: T });
  await seedSnapshot(sql, { itemId: item, city: 'Bridgewatch', quality, buy: 900, buyDate: T });
}

test('given quality-1 europe snapshots, the gap of T4_BAG is the buy/sell pair with margin after 8% tax', async () => {
  await seedBase();
  const r = await getGaps(app(), 'item=T4_BAG&server=europe');
  expect(r.status).toBe(200);
  expect(r.body.total).toBe(1);
  expect(r.items.length).toBe(1);
  const row = r.items[0];
  expect(row.itemId).toBe('T4_BAG');
  expect(row.name).toBe((await storedNames(sql, 'T4_BAG'))!.en);
  expect(row.buyCity).toBe('Martlock');
  expect(row.buyPrice).toBe(1000);
  expect(row.sellCity).toBe('Caerleon');
  expect(row.sellPrice).toBe(1300);
  expect(row.margin).toBe(196);
  expect(row.marginPct).toBe(19.6);
  expect(row.stale).toBe(false);
  expect(new Date(row.buyDate).getTime()).toBe(T.getTime());
  expect(new Date(row.sellDate).getTime()).toBe(T.getTime());
});

test('with premium=1 the tax is 4%: margin 248, marginPct 24.8', async () => {
  await seedBase();
  const r = await getGaps(app(), 'item=T4_BAG&server=europe&premium=1');
  expect(r.status).toBe(200);
  expect(r.items[0].margin).toBe(248);
  expect(r.items[0].marginPct).toBe(24.8);
});

test('the Black Market is a sell city but never a buy city', async () => {
  await seedBase();
  await seedSnapshot(sql, { city: 'Black Market', sell: 500, sellDate: T, buy: 1400, buyDate: T });
  const r = await getGaps(app(), 'item=T4_BAG');
  expect(r.status).toBe(200);
  const row = r.items[0];
  expect(row.buyCity).toBe('Martlock');
  expect(row.buyPrice).toBe(1000);
  expect(row.sellCity).toBe('Black Market');
  expect(row.sellPrice).toBe(1400);
  expect(row.margin).toBe(288);
});

test('a gap whose margin is not positive is left out', async () => {
  await seedSnapshot(sql, { city: 'Martlock', sell: 1000, sellDate: T });
  await seedSnapshot(sql, { city: 'Caerleon', buy: 1050, buyDate: T });
  const r = await getGaps(app(), 'item=T4_BAG');
  expect(r.status).toBe(200);
  expect(r.body).toEqual({ items: [], total: 0 });
});

test('a buy date older than STALE_AFTER_HOURS makes the row stale', async () => {
  await seedBase('T4_BAG', 1, hoursAgo(7));
  const r = await getGaps(app(), 'item=T4_BAG');
  expect(r.status).toBe(200);
  expect(r.items[0].stale).toBe(true);
});

test('category=bags sorts by margin descending and paginates with the full total', async () => {
  await seedBase('T4_BAG');
  await seedSnapshot(sql, { itemId: 'T5_BAG', city: 'Martlock', sell: 2000, sellDate: T });
  await seedSnapshot(sql, { itemId: 'T5_BAG', city: 'Caerleon', buy: 3000, buyDate: T });
  const all = await getGaps(app(), 'category=bags');
  expect(all.status).toBe(200);
  expect(all.body.total).toBe(2);
  expect(all.items.map((i) => i.itemId)).toEqual(['T5_BAG', 'T4_BAG']);
  const page = await getGaps(app(), 'category=bags&limit=1&offset=1');
  expect(page.body.total).toBe(2);
  expect(page.items.map((i) => i.itemId)).toEqual(['T4_BAG']);
});

test('lang=fr gives the French name', async () => {
  await seedBase();
  const r = await getGaps(app(), 'item=T4_BAG&lang=fr');
  expect(r.items[0].name).toBe((await storedNames(sql, 'T4_BAG'))!.fr!);
});

test('quality=2 uses quality-2 snapshots; the default quality 1 finds nothing', async () => {
  await seedBase('T4_BAG', 2);
  const q2 = await getGaps(app(), 'item=T4_BAG&quality=2');
  expect(q2.status).toBe(200);
  expect(q2.items[0].margin).toBe(196);
  const q1 = await getGaps(app(), 'item=T4_BAG');
  expect(q1.body).toEqual({ items: [], total: 0 });
});

test('an unknown item or category answers 200 with an empty list', async () => {
  for (const q of ['item=NOPE', 'category=nope']) {
    const r = await getGaps(app(), q);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ items: [], total: 0 });
  }
});

test('invalid queries answer 400 invalid_query with an English message', async () => {
  const queries = [
    'item=T4_BAG&category=bags',
    '',
    'item=T4_BAG&quality=6',
    'item=T4_BAG&quality=0',
    'item=T4_BAG&limit=0',
    'item=T4_BAG&limit=101',
    'item=T4_BAG&offset=-1',
    'item=T4_BAG&premium=yes',
    'item=T4_BAG&server=mars',
    'item=T4_BAG&lang=de',
  ];
  for (const q of queries) {
    const r = await getGaps(app(), q);
    expect([q, r.status]).toEqual([q, 400]);
    expect(r.body.code).toBe('invalid_query');
    expect(typeof r.body.message).toBe('string');
    expect(r.body.message.length).toBeGreaterThan(0);
  }
});
