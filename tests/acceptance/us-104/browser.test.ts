// #104 (browser) criteria on the routes page. APP_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6 on ROUTES_DB_URL.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { clearSnapshots, hoursAgo, seedSnapshot } from '../support/prices.ts';
import { fmt, startRoutesBrowser } from '../support/routes.ts';

const app = process.env.APP_URL ?? '';
let sql: Sql;
let b: Awaited<ReturnType<typeof startRoutesBrowser>>;
const T = hoursAgo(1);

beforeAll(async () => {
  if (!app) throw new Error('APP_URL is not set: the app did not start (see run.sh output)');
  sql = connect(process.env.ROUTES_DB_URL ?? '');
  const imp = await makeImport(process.env.ROUTES_DB_URL ?? '');
  expect(imp.code).toBe(0);
  await clearSnapshots(sql);
  await seedSnapshot(sql, { city: 'Martlock', sell: 1000, sellDate: T });
  await seedSnapshot(sql, { city: 'Caerleon', buy: 1300, buyDate: T, sell: 1500, sellDate: T });
  b = await startRoutesBrowser(app);
}, 120_000);
afterAll(async () => {
  await b?.close();
  await sql?.end({ timeout: 5 });
}, 60_000);

test('the language switch on /en/market/routes?q=T4_BAG&premium=1 lands on /fr with the same query and row', async () => {
  const v = await b.visitor();
  try {
    await v.open('/en/market/routes?q=T4_BAG&premium=1');
    expect((await v.rowTexts())[0]).toContain('248');
    await v.clickLangSwitch();
    await v.waitForPath('/fr/market/routes?q=T4_BAG&premium=1');
    const rows = await v.rowTexts();
    expect(rows.length).toBe(1);
    expect(rows[0]).toContain(fmt('fr', 248));
  } finally {
    await v.close();
  }
});

test('typing T4_BAG in routes-input and submitting goes to /en/market/routes?q=T4_BAG and shows the row', async () => {
  const v = await b.visitor();
  try {
    await v.open('/en/market/routes');
    await v.typeQuery('T4_BAG');
    await v.submitForm();
    await v.waitForPath('/en/market/routes?q=T4_BAG');
    const rows = await v.rowTexts();
    expect(rows.length).toBe(1);
    expect(rows[0]).toContain('196');
  } finally {
    await v.close();
  }
});
