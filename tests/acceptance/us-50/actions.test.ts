// #50: no-JS form actions ?/track and ?/untrack, unknown item, and the i18n criterion.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { baseUrl } from '../support/app.ts';
import { connect, rowCount, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { clearWatchlist, getWatchlist, findWatched } from '../support/watchlist.ts';
import { postAction, unknownItemTexts } from '../support/market-watchlist.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;
beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearWatchlist(sql);
});

describe('no-JS form actions', () => {
  test('POST /en/market?/track itemId=T4_BAG redirects 303 to /en/market and T4_BAG is watched; ?/untrack removes it', async () => {
    const res = await postAction(baseUrl(), 'track', 'T4_BAG');
    expect(res.status).toBe(303);
    expect(new URL(res.location ?? '', baseUrl()).pathname + new URL(res.location ?? '', baseUrl()).search).toBe('/en/market');
    const api = await getWatchlist(baseUrl());
    expect(findWatched(api, 'T4_BAG')?.priority).toBe('normal');

    const un = await postAction(baseUrl(), 'untrack', 'T4_BAG');
    expect(un.status).toBe(303);
    expect((await getWatchlist(baseUrl())).body).toEqual({ items: [] });
  });

  test('the redirect keeps the query string', async () => {
    const res = await postAction(baseUrl(), 'track', 'T4_BAG', 'en', 'q=bag&tier=4');
    expect(res.status).toBe(303);
    const loc = new URL(res.location ?? '', baseUrl());
    expect(loc.pathname + loc.search).toBe('/en/market?q=bag&tier=4');
  });
});

describe('unknown item', () => {
  test('POST ?/track itemId=NOPE answers 400 with the translated message and writes nothing', async () => {
    const res = await postAction(baseUrl(), 'track', 'NOPE');
    expect(res.status).toBe(400);
    const texts = unknownItemTexts('en');
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.some((s) => res.text.includes(s))).toBe(true);
    expect(await rowCount(sql, 'watchlist')).toBe(0);
  });
});
