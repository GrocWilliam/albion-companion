// #49: GET/PUT /api/watchlist on the built app (WATCH_URL), with a migrated, imported test database.
// Each test sends few PUTs: all of them count toward the 30-per-minute limit of this app instance.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import {
  addItem,
  addItems,
  clearWatchlist,
  findWatched,
  getWatchlist,
  locationIdsOf,
  priceTableCounts,
  putWatchlist,
  removeItems,
  seedWatched,
  watchlistRows,
  watchlistTotal,
} from '../support/watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
const app = () => {
  const v = process.env.WATCH_URL;
  if (!v) throw new Error('WATCH_URL is not set: the app did not start (see run.sh output)');
  return v;
};
let sql: Sql;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
  sql = connect(url);
  expect((await makeImport(url)).code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearWatchlist(sql);
});

describe('GET /api/watchlist', () => {
  test('an empty watchlist gives 200 {"items":[]}', async () => {
    const r = await getWatchlist(app());
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ items: [] });
  });

  test('lang=fr gives the French name; lang=de is 400 invalid_query', async () => {
    await seedWatched(sql, 'T4_BAG', 'normal');
    const fr = await getWatchlist(app(), 'lang=fr');
    expect(fr.status).toBe(200);
    expect(findWatched(fr, 'T4_BAG')?.name).toContain('Sac');
    const en = await getWatchlist(app(), 'lang=en');
    expect(findWatched(en, 'T4_BAG')?.name).not.toContain('Sac');
    const bad = await getWatchlist(app(), 'lang=de');
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('invalid_query');
  });
});

describe('PUT /api/watchlist', () => {
  test('adding T4_BAG: 200, priority normal, 8 locations; GET lists the same; 8 rows in the table', async () => {
    const before = await priceTableCounts(sql);
    const r = await addItem(app(), 'T4_BAG');
    expect(r.status).toBe(200);
    const item = findWatched(r, 'T4_BAG');
    expect(item).toBeDefined();
    expect(item!.priority).toBe('normal');
    expect(item!.locations).toHaveLength(8);
    expect(item!.locations).toEqual([...item!.locations].sort());
    expect([...item!.locations].sort()).toEqual(await locationIdsOf(sql));
    const g = await getWatchlist(app());
    expect(findWatched(g, 'T4_BAG')).toEqual(item);
    expect(g.body.items.filter((i: any) => i.itemId === 'T4_BAG')).toHaveLength(1);
    expect(await watchlistRows(sql, 'T4_BAG')).toHaveLength(8);
    expect(await priceTableCounts(sql)).toEqual(before);
  });

  test('re-adding keeps the higher priority: high then normal stays high', async () => {
    await seedWatched(sql, 'T4_BAG', 'high');
    const r = await addItem(app(), 'T4_BAG', 'normal');
    expect(r.status).toBe(200);
    expect(findWatched(r, 'T4_BAG')?.priority).toBe('high');
    expect((await watchlistRows(sql, 'T4_BAG')).every((x) => x.priority === 'high')).toBe(true);
  });

  test('re-adding with a higher priority raises it: low then high becomes high', async () => {
    await seedWatched(sql, 'T4_BAG', 'low');
    const r = await addItem(app(), 'T4_BAG', 'high');
    expect(r.status).toBe(200);
    expect(findWatched(r, 'T4_BAG')?.priority).toBe('high');
    expect((await watchlistRows(sql, 'T4_BAG')).every((x) => x.priority === 'high')).toBe(true);
  });

  test('removing T4_BAG: 200, gone from the list and from the table', async () => {
    await seedWatched(sql, 'T4_BAG', 'normal');
    const r = await removeItems(app(), 'T4_BAG');
    expect(r.status).toBe(200);
    expect(findWatched(r, 'T4_BAG')).toBeUndefined();
    expect(findWatched(await getWatchlist(app()), 'T4_BAG')).toBeUndefined();
    expect(await watchlistRows(sql, 'T4_BAG')).toHaveLength(0);
  });

  test('an unknown id is 400 unknown_item naming it, and nothing is written', async () => {
    const one = await addItems(app(), 'NOPE');
    expect(one.status).toBe(400);
    expect(one.body.code).toBe('unknown_item');
    expect(one.body.message).toContain('NOPE');
    const two = await addItems(app(), 'T4_BAG', 'NOPE');
    expect(two.status).toBe(400);
    expect(two.body.code).toBe('unknown_item');
    expect(two.body.message).toContain('NOPE');
    expect(await watchlistTotal(sql)).toBe(0);
  });

  const manyAdds = Array.from({ length: 101 }, () => ({ itemId: 'T4_BAG' }));
  const invalid: [string, unknown][] = [
    ['{}', {}],
    ['an empty add list', { add: [] }],
    ['a non-JSON body', 'this is not json'],
    ['an unknown priority', { add: [{ itemId: 'T4_BAG', priority: 'urgent' }] }],
    ['101 adds', { add: manyAdds }],
    ['the same id in add and remove', { add: [{ itemId: 'T4_BAG' }], remove: ['T4_BAG'] }],
  ];
  for (const [name, body] of invalid) {
    test(`${name} is 400 invalid_body and writes nothing`, async () => {
      const r = await putWatchlist(app(), body);
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('invalid_body');
      expect(await watchlistTotal(sql)).toBe(0);
    });
  }
});
