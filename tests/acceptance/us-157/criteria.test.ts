// #157 (browser): the two criteria that had no test, on a seedE2e app, and their listing in docs/acceptance.md.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { acceptanceRows, englishOnlyValues, launch, readPriceSheet, rowFor, runCoveringTest, switchToFrench } from '../support/acceptance-doc.ts';
import { pagesFor, removeSeedTmp, runSeed, startSeededApp, startTestDb, type SeedRun, type TestDb } from '../support/e2e-seed.ts';
import { readRepoFile } from '../support/repo.ts';

const STALE_CRITERION = 'Given AODP unavailable, a price page shows the latest data, marked stale, with no error.';
const FRENCH_START = 'Switching EN → FR on any page';

let db: TestDb;
let run: SeedRun;
let browser: any;
let fresh: { baseUrl: string; stop: () => Promise<void> };
let staleApp: { baseUrl: string; stop: () => Promise<void> };

beforeAll(async () => {
  db = await startTestDb();
  run = await runSeed(db.url);
  if (!run.result) throw new Error('seedE2e failed: ' + run.error);
  fresh = await startSeededApp(db.url);
  // The collector cannot reach AODP for longer than STALE_AFTER_HOURS: the same database seen with a threshold
  // shorter than the age of every collected price.
  const before = process.env.STALE_AFTER_HOURS;
  process.env.STALE_AFTER_HOURS = '0.001';
  try {
    staleApp = await startSeededApp(db.url);
  } finally {
    if (before === undefined) delete process.env.STALE_AFTER_HOURS;
    else process.env.STALE_AFTER_HOURS = before;
  }
  browser = await launch();
}, 300_000);

afterAll(async () => {
  await browser?.close();
  await fresh?.stop();
  await staleApp?.stop();
  await db?.stop();
  if (run) removeSeedTmp(run);
}, 60_000);

const staleLabel = () => JSON.parse(readRepoFile('messages/en.json')).market_price_stale as string;

describe('Given AODP unavailable, a price page shows the latest data, marked stale, with no error.', () => {
  test('/en/market/T4_BAG answers 200 with the last prices, each marked Stale with its age, and no error panel', async () => {
    const sheet = await readPriceSheet(browser, staleApp.baseUrl, '/en/market/T4_BAG', staleLabel());
    expect(staleLabel()).toBe('Stale');
    expect(sheet.status).toBe(200);
    expect(sheet.errorPanels).toBe(0);
    expect(sheet.rows.length).toBeGreaterThan(0);
    for (const row of sheet.rows) {
      expect(row.age, row.text).toMatch(/\d/);
      expect(row.staleMarks, row.text).toBeGreaterThan(0);
    }
  });

  test('it is listed in docs/acceptance.md and its covering test passes', async () => {
    const row = rowFor(acceptanceRows(), STALE_CRITERION);
    expect(row).toBeDefined();
    const r = await runCoveringTest(row!.file, row!.name);
    expect(r.code).toBe(0);
    expect(r.ran).toBe(true);
  }, 300_000);
});

describe('Switching EN → FR on any page reloads it in French with the same filters and state, with no English UI string left.', () => {
  test('each of the 12 pages keeps its query and shows no English-only catalog string in French', async () => {
    const pages = await pagesFor(run.result!);
    expect(pages).toHaveLength(12);
    const english = englishOnlyValues();
    for (const p of pages) {
      const r = await switchToFrench(browser, fresh.baseUrl, p.path, p.testid);
      const search = (u: string) => u.slice(u.indexOf('?') === -1 ? u.length : u.indexOf('?'));
      expect(r.after.startsWith('/fr'), p.name).toBe(true);
      expect(search(r.after), `${p.name}: same query`).toBe(search(r.before));
      expect(r.texts.filter((t) => english.has(t)), `${p.name}: English strings left`).toEqual([]);
    }
  }, 240_000);

  test('it is listed in docs/acceptance.md and its covering test passes', async () => {
    const row = rowFor(acceptanceRows(), FRENCH_START);
    expect(row).toBeDefined();
    const r = await runCoveringTest(row!.file, row!.name);
    expect(r.code).toBe(0);
    expect(r.ran).toBe(true);
  }, 300_000);
});
