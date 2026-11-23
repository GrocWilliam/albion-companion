// #104: the Trade Routes page. APP_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6 on ROUTES_DB_URL; NODB_URL: no database.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { storedNames } from '../support/catalog.ts';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';
import { fmt, hasTestId, hrefOf, norm, openRoutes, routeRows, staleTexts, textOf, visibleText } from '../support/routes.ts';

const need = (n: string) => {
  const v = process.env[n];
  if (!v) throw new Error(`${n} is not set: the app did not start (see run.sh output)`);
  return v;
};
process.env.BASE_URL ??= process.env.APP_URL;
let sql: Sql;
const T = hoursAgo(1);

beforeAll(async () => {
  sql = connect(need('ROUTES_DB_URL'));
  const imp = await makeImport(need('ROUTES_DB_URL'));
  if (imp.code !== 0) console.error(imp.stdout, imp.stderr);
  expect(imp.code).toBe(0);
}, 120_000);
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});
beforeEach(async () => {
  await clearSnapshots(sql);
});

/** Martlock sells at `buy`, Caerleon buys at `sell`; other cities are worse on both sides. */
async function seedGap(item = 'T4_BAG', buy = 1000, sell = 1300, buyDate = T) {
  await seedSnapshot(sql, { itemId: item, city: 'Martlock', sell: buy, sellDate: buyDate });
  await seedSnapshot(sql, { itemId: item, city: 'Caerleon', buy: sell, buyDate: T, sell: sell + 200, sellDate: T });
  await seedSnapshot(sql, { itemId: item, city: 'Lymhurst', sell: buy + 200, sellDate: T, buy: buy + 100, buyDate: T });
}

describe('market page link', () => {
  for (const lang of ['en', 'fr']) {
    test(`GET /${lang}/market holds market-routes-link to /${lang}/market/routes`, async () => {
      const { getPage } = await import('../support/layout.ts');
      const page = await getPage(`/${lang}/market`);
      expect(page.status).toBe(200);
      expect(hrefOf(page, 'market-routes-link')).toBe(`/${lang}/market/routes`);
    });
  }
});

test('with no query the routes page answers 200 with routes-input and no routes-table', async () => {
  const page = await openRoutes('en');
  expect(page.status).toBe(200);
  expect(hasTestId(page, 'routes-input')).toBe(true);
  expect(hasTestId(page, 'routes-table')).toBe(false);
  expect(hasTestId(page, 'item-name')).toBe(false);
});

test('?q=T4_BAG shows one row: name, Martlock 1,000, Caerleon 1,300, margin 196, 19.6 %, ages', async () => {
  await seedGap();
  const page = await openRoutes('en', 'q=T4_BAG');
  expect(page.status).toBe(200);
  expect(hasTestId(page, 'routes-table')).toBe(true);
  const rows = routeRows(page);
  expect(rows.length).toBe(1);
  const name = (await storedNames(sql, 'T4_BAG'))!.en;
  const row = rows[0];
  expect(row).toContain(name);
  for (const s of ['Martlock', '1,000', 'Caerleon', '1,300', '196', '19.6']) expect(row).toContain(s);
  expect(row).toContain('%');
  // the age of each price: two "1 h"-style ages
  expect(row.match(/\b1\s*h\b/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
});

test('?q=t4_bag (case-insensitive) shows the same row', async () => {
  await seedGap();
  const a = routeRows(await openRoutes('en', 'q=T4_BAG'));
  const b = routeRows(await openRoutes('en', 'q=t4_bag'));
  expect(b.length).toBe(1);
  expect(b).toEqual(a);
});

test("?q=<T4_BAG's English name> shows the row of the first search hit (T4_BAG)", async () => {
  await seedGap();
  const name = (await storedNames(sql, 'T4_BAG'))!.en;
  const rows = routeRows(await openRoutes('en', `q=${encodeURIComponent(name)}`));
  expect(rows.length).toBe(1);
  expect(rows[0]).toContain(name);
  expect(rows[0]).toContain('196');
});

test('?q=T4_BAG&premium=1 shows margin 248', async () => {
  await seedGap();
  const rows = routeRows(await openRoutes('en', 'q=T4_BAG&premium=1'));
  expect(rows.length).toBe(1);
  expect(rows[0]).toContain('248');
  expect(rows[0]).not.toMatch(/\b196\b/);
});

test('?kind=category&q=bags shows two rows, T5_BAG (the larger gap) first', async () => {
  await seedGap('T4_BAG', 1000, 1300);
  await seedGap('T5_BAG', 2000, 3000);
  const page = await openRoutes('en', 'kind=category&q=bags');
  expect(page.status).toBe(200);
  const rows = routeRows(page);
  expect(rows.length).toBe(2);
  const n4 = (await storedNames(sql, 'T4_BAG'))!.en;
  const n5 = (await storedNames(sql, 'T5_BAG'))!.en;
  expect(rows[0]).toContain(n5);
  expect(rows[1]).toContain(n4);
});

test('a Martlock price 7 hours old (stale after 6) shows the stale marker text and the age', async () => {
  await seedGap('T4_BAG', 1000, 1300, hoursAgo(7));
  const rows = routeRows(await openRoutes('en', 'q=T4_BAG'));
  expect(rows.length).toBe(1);
  expect(staleTexts('en').some((t) => rows[0].includes(t))).toBe(true);
  expect(rows[0]).toMatch(/\b7\s*h\b/);
});

test('a fresh row shows no stale marker text', async () => {
  await seedGap();
  const rows = routeRows(await openRoutes('en', 'q=T4_BAG'));
  expect(staleTexts('en').some((t) => rows[0].includes(t))).toBe(false);
});

test('no positive gap: routes-empty is shown and there is no routes-row', async () => {
  // no city buys above 900 (seedGap would give Lymhurst a 1,100 buy price)
  await seedSnapshot(sql, { itemId: 'T4_BAG', city: 'Martlock', sell: 1000, sellDate: T });
  await seedSnapshot(sql, { itemId: 'T4_BAG', city: 'Caerleon', buy: 900, buyDate: T, sell: 1100, sellDate: T });
  const page = await openRoutes('en', 'q=T4_BAG');
  expect(page.status).toBe(200);
  expect(hasTestId(page, 'routes-empty')).toBe(true);
  expect(textOf(page, 'routes-empty')).not.toBe('');
  expect(routeRows(page).length).toBe(0);
});

test('?q=T4_BAG&quality=9&kind=x answers 200 with the quality-1 item-mode result', async () => {
  await seedGap();
  const page = await openRoutes('en', 'q=T4_BAG&quality=9&kind=x');
  expect(page.status).toBe(200);
  const rows = routeRows(page);
  expect(rows.length).toBe(1);
  expect(rows[0]).toContain('196');
});

test('with an unreachable database the page is 200 with routes-error (translated) and the form', async () => {
  const { getPage } = await import('../support/layout.ts');
  const prev = process.env.BASE_URL;
  process.env.BASE_URL = need('NODB_URL');
  try {
    const res = await getPage('/en/market/routes?q=T4_BAG');
    expect(res.status).toBe(200);
    expect(hasTestId(res, 'routes-input')).toBe(true);
    expect(hasTestId(res, 'routes-error')).toBe(true);
    const text = textOf(res, 'routes-error')!;
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toMatch(/market_routes_/);
    expect(hasTestId(res, 'routes-table')).toBe(false);
  } finally {
    process.env.BASE_URL = prev;
  }
});

test('/fr/market/routes?q=T4_BAG uses the French catalog and the French number format', async () => {
  await seedGap();
  const page = await openRoutes('fr', 'q=T4_BAG');
  expect(page.status).toBe(200);
  const rows = routeRows(page);
  expect(rows.length).toBe(1);
  const names = (await storedNames(sql, 'T4_BAG'))!;
  expect(rows[0]).toContain(names.fr ?? names.en);
  for (const n of [1000, 1300, 196, 19.6]) expect(rows[0]).toContain(fmt('fr', n));
  expect(rows[0]).toContain('Martlock');
  // French page chrome, not English
  expect(visibleText(page)).toContain('Routes marchandes');
});
