// #105: GET /api/craft/ranking on the built app (RANK_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6) with a
// migrated database imported from tests/fixtures/dumps (RANK_DB_URL) and the story's Martlock prices (given.ts).
// This file sends 13 evaluate requests: under the evaluate endpoint's 30-per-minute limit.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { storedNames } from '../support/catalog.ts';
import { evaluateCraftOverHttp, latestConstantDate } from '../support/craft-api.ts';
import type { Sql } from '../support/db.ts';
import { getRanking, rankedIds, rankedRow } from '../support/ranking.ts';
import { clearWatchlist, watchlistRows } from '../support/watchlist.ts';
import { appUrl, BAGS, byName, openImportedDb, PRICED, UNPRICED } from './given.ts';

let sql: Sql;
const app = () => appUrl('RANK_URL');
const BASE = { category: 'bags', craftCity: 'Martlock' };

beforeAll(async () => {
  sql = await openImportedDb('RANK_DB_URL');
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

test('given the Martlock prices, the profit ranking of bags is 200, total 5, T4, T5, T6, then T7/T8 by name with null profit', async () => {
  // The given: evaluate puts T4 high positive, T5 lower positive, T6 negative.
  const profits: Record<string, number> = {};
  for (const id of PRICED) {
    const e = await evaluateCraftOverHttp(app(), { itemId: id, batches: 1, craftCity: 'Martlock' });
    expect(e.status).toBe(200);
    profits[id] = e.body.perBatch.profit;
  }
  expect(profits.T4_BAG).toBeGreaterThan(profits.T5_BAG);
  expect(profits.T5_BAG).toBeGreaterThan(0);
  expect(profits.T6_BAG).toBeLessThan(0);

  const r = await getRanking(app(), { ...BASE, sort: 'profit' });
  expect(r.status).toBe(200);
  expect(r.body.total).toBe(5);
  expect(rankedIds(r)).toEqual(['T4_BAG', 'T5_BAG', 'T6_BAG', ...(await byName(sql, UNPRICED))]);
  for (const id of UNPRICED) expect(rankedRow(r, id)!.profitPerBatch).toBeNull();
  for (const id of BAGS) expect(rankedRow(r, id)!.name).toBe((await storedNames(sql, id))!.en);
});

test('each ranked row equals POST /api/craft/evaluate {itemId, batches: 1, craftCity: "Martlock"}, constantsVersion too', async () => {
  const r = await getRanking(app(), { ...BASE, sort: 'profit' });
  expect(r.status).toBe(200);
  expect(r.items.length).toBe(5);
  for (const id of BAGS) {
    const e = await evaluateCraftOverHttp(app(), { itemId: id, batches: 1, craftCity: 'Martlock' });
    expect(e.status).toBe(200);
    const row = rankedRow(r, id)!;
    expect([id, row.profitPerBatch]).toEqual([id, e.body.perBatch.profit]);
    expect([id, row.profitPerUnit]).toEqual([id, e.body.perUnit]);
    expect([id, row.margin]).toEqual([id, e.body.marginPct]);
    expect([id, row.stale]).toEqual([id, e.body.stale]);
    expect([id, row.warnings]).toEqual([id, e.body.warnings.length]);
    expect(r.body.constantsVersion).toBe(e.body.constantsVersion);
  }
});

test('sort=margin orders the items by margin descending, null margins last by name', async () => {
  const r = await getRanking(app(), { ...BASE, sort: 'margin' });
  expect(r.status).toBe(200);
  expect(r.body.total).toBe(5);
  // T5 has the best margin of the given data although T4 has the best profit.
  expect(rankedIds(r)).toEqual(['T5_BAG', 'T4_BAG', 'T6_BAG', ...(await byName(sql, UNPRICED))]);
  const margins = r.items.map((i) => i.margin);
  const known = margins.filter((m): m is number => m !== null);
  expect(known.length).toBe(3);
  expect(known).toEqual([...known].sort((a, b) => b - a));
  expect(margins.slice(3)).toEqual([null, null]);
});

test('with focus=1&premium=1&buyStrategy=order&sellStrategy=order, every row equals evaluate with the same options', async () => {
  const r = await getRanking(app(), {
    ...BASE,
    focus: 1,
    premium: 1,
    buyStrategy: 'order',
    sellStrategy: 'order',
  });
  expect(r.status).toBe(200);
  expect(r.items.length).toBe(5);
  const plain = await getRanking(app(), BASE);
  expect(rankedRow(r, 'T4_BAG')!.profitPerBatch).not.toBe(rankedRow(plain, 'T4_BAG')!.profitPerBatch);
  for (const id of BAGS) {
    const e = await evaluateCraftOverHttp(app(), {
      itemId: id,
      batches: 1,
      craftCity: 'Martlock',
      focus: true,
      premium: true,
      buyStrategy: 'order',
      sellStrategy: 'order',
    });
    expect(e.status).toBe(200);
    const row = rankedRow(r, id)!;
    expect([id, row.profitPerBatch]).toEqual([id, e.body.perBatch.profit]);
    expect([id, row.profitPerUnit]).toEqual([id, e.body.perUnit]);
    expect([id, row.margin]).toEqual([id, e.body.marginPct]);
    expect([id, row.stale]).toEqual([id, e.body.stale]);
    expect([id, row.warnings]).toEqual([id, e.body.warnings.length]);
  }
});

describe('pagination', () => {
  test('limit=2 returns 2 items (the first two) and total 5', async () => {
    const all = await getRanking(app(), BASE);
    const r = await getRanking(app(), { ...BASE, limit: 2 });
    expect(r.status).toBe(200);
    expect(r.items.length).toBe(2);
    expect(r.body.total).toBe(5);
    expect(rankedIds(r)).toEqual(rankedIds(all).slice(0, 2));
  });

  test('offset=4 returns only the fifth item, total 5', async () => {
    const all = await getRanking(app(), BASE);
    const r = await getRanking(app(), { ...BASE, offset: 4 });
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(5);
    expect(rankedIds(r)).toEqual([rankedIds(all)[4]]);
  });
});

test('category=nope answers 200 with items [], total 0 and a constantsVersion', async () => {
  const r = await getRanking(app(), { category: 'nope' });
  expect(r.status).toBe(200);
  expect(r.body.items).toEqual([]);
  expect(r.body.total).toBe(0);
  expect(r.body.constantsVersion).toBe((await latestConstantDate(sql))!);
});

/** A test name for a raw query: long category values shown by their length. */
const label = (q: string) => q.replace(/category=(a{20,})/, (_, a: string) => `category=<${a.length} chars>`);

describe('invalid queries answer 400 invalid_query', () => {
  const cases = [
    'craftCity=Martlock',
    'category=',
    `category=${'a'.repeat(101)}`,
    'category=bags&craftCity=Black%20Market',
    'category=bags&sort=price',
    'category=bags&focus=yes',
    'category=bags&premium=yes',
    'category=bags&buyStrategy=x',
    'category=bags&sellStrategy=x',
    'category=bags&limit=0',
    'category=bags&limit=101',
    'category=bags&offset=-1',
    'category=bags&lang=de',
    'category=bags&server=mars',
    'category=bags&unknown=1',
  ];
  for (const q of cases) {
    test(`${label(q)} answers 400 invalid_query`, async () => {
      const r = await getRanking(app(), q);
      expect(r.status).toBe(400);
      expect(r.body?.code).toBe('invalid_query');
      expect(typeof r.body.message).toBe('string');
      expect(r.body.message.length).toBeGreaterThan(0);
    });
  }

  const accepted = [
    `category=${'a'.repeat(100)}`,
    'category=bags&limit=1',
    'category=bags&limit=100',
    'category=bags&offset=0',
    'category=bags&focus=true&premium=false',
    'category=bags&focus=0&premium=1',
    'category=bags&craftCity=Bridgewatch&server=europe&lang=fr&sort=margin',
  ];
  for (const q of accepted) {
    test(`the boundary ${label(q)} answers 200`, async () => {
      const r = await getRanking(app(), q);
      expect(r.status).toBe(200);
    });
  }
});

test('given an empty watchlist, the ranking of bags adds normal rows for T4_BAG to T8_BAG and their direct resources', async () => {
  await clearWatchlist(sql);
  const r = await getRanking(app(), BASE);
  expect(r.status).toBe(200);
  const ids = BAGS.flatMap((b) => [b, b.replace('_BAG', '_CLOTH'), b.replace('_BAG', '_LEATHER')]);
  for (const id of ids) {
    const rows = await watchlistRows(sql, id);
    expect([id, rows.length > 0]).toEqual([id, true]);
    expect([id, rows.every((row) => row.priority === 'normal')]).toEqual([id, true]);
  }
});

test('lang=fr gives each name in French', async () => {
  const r = await getRanking(app(), { ...BASE, lang: 'fr' });
  expect(r.status).toBe(200);
  expect(r.items.length).toBe(5);
  for (const id of BAGS) expect([id, rankedRow(r, id)!.name]).toEqual([id, (await storedNames(sql, id))!.fr!]);
});
