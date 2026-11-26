// #155: the item price history journey (docs/prd.md journey 2) in a browser on the seedE2e app, 1280×800, EN.
// The tests run in order and share one visitor: each step starts from the state the previous one left.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { runSeed, startSeededApp, startTestDb, type SeedRun, type TestDb } from '../support/e2e-seed.ts';
import { startJourneyBrowser, type Journey } from '../support/journey-history.ts';

let db: TestDb | undefined;
let sql: Sql | undefined;
let app: { baseUrl: string; stop: () => Promise<void> } | undefined;
let run: SeedRun | undefined;
let browser: Awaited<ReturnType<typeof startJourneyBrowser>> | undefined;
let user: Journey;
let bagName = '';
let martlockSell = 0;

const ID = 'T4_BAG';
const enNumber = (n: number) => new Intl.NumberFormat('en-US').format(n);
const collapse = (s: string) => s.replace(/[\s  ]+/g, ' ');

beforeAll(async () => {
  db = await startTestDb();
  run = await runSeed(db.url);
  if (!run.result) throw new Error('seedE2e failed: ' + run.error);
  sql = connect(db.url);
  const [item] = await sql`select names->>'en' as en from items where item_id = ${ID}`;
  bagName = item.en as string;
  const [snap] = await sql`
    select sell_price_min from price_snapshots
    where item_id = ${ID} and location_id = 'Martlock' and quality = 1 and server = 'europe'`;
  martlockSell = Number(snap.sell_price_min);
  app = await startSeededApp(db.url);
  browser = await startJourneyBrowser(app.baseUrl);
  user = await browser.visitor();
}, 300_000);

afterAll(async () => {
  await user?.close();
  await browser?.close();
  await app?.stop();
  await sql?.end({ timeout: 5 });
  await db?.stop();
}, 60_000);

describe('journey: search, open the sheet, read history', () => {
  test('searching "bag" on /en/market lists T4_BAG by its English name', async () => {
    await user.open('/en/market');
    await user.search('bag');
    await user.waitForPath('/en/market?q=bag');
    const rows = await user.resultRows();
    expect(rows.some((r) => r.includes(bagName))).toBe(true);
  });

  test('opening the T4_BAG result goes to its sheet showing its name', async () => {
    await user.openResult(bagName);
    await user.waitForPath(`/en/market/${ID}`);
    expect(await user.itemName()).toBe(bagName);
  });

  test('the price table has 8 rows; Martlock is 1 h old with an English-formatted price; Black Market is stale', async () => {
    expect(await user.priceRowCount()).toBe(8);

    const martlock = collapse(await user.priceRowText('Martlock'));
    expect(martlock).toContain(collapse(enNumber(martlockSell)));
    expect(await user.priceAge('Martlock')).toBe('1 h ago');

    expect(await user.staleMarks('Black Market', 'Stale')).toBeGreaterThanOrEqual(1);
    // The story says "1 d ago" for a price 30 h old, but ageOf (floored, hours under 48 h) gives "30 h ago": both
    // spellings of that age are accepted, nothing else (a fresh "1 h ago" would mean the row is not stale).
    expect(await user.priceAge('Black Market')).toMatch(/^(1 d|30 h) ago$/);
  });

  test('the history chart shows a series line and lists at least one point', async () => {
    expect(await user.chartLines()).toBeGreaterThanOrEqual(1);
    expect(await user.chartPoints()).toBeGreaterThanOrEqual(1);
  });

  test('choosing period 24h puts period=24h in the URL and reloads the chart with a line', async () => {
    await user.choosePeriod('24h');
    await user.waitForPath(`/en/market/${ID}?period=24h`);
    expect(user.path()).toContain('period=24h');
    await user.waitForHistorySpan(24);
    expect(await user.chartLines()).toBeGreaterThanOrEqual(1);
  });

  test('choosing step 1 keeps period=24h, adds scale=1 and reloads the chart', async () => {
    await user.chooseScale('1');
    await user.waitForPath(`/en/market/${ID}?period=24h&scale=1`);
    const url = new URL('http://x' + user.path());
    expect(url.searchParams.get('period')).toBe('24h');
    expect(url.searchParams.get('scale')).toBe('1');
    await user.waitForHistoryRequest('scale', '1');
    expect(await user.chartLines()).toBeGreaterThanOrEqual(1);
  });

  test('switching to FR keeps period=24h&scale=1 and shows the Martlock age in French', async () => {
    await user.clickLangSwitch();
    await user.waitForPath(`/fr/market/${ID}?period=24h&scale=1`);
    expect(await user.priceAge('Martlock')).toBe('il y a 1 h');
  });
});
