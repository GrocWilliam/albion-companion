// #143: seedE2e on a fresh migrated test database (after make build), what it wrote, the app on that database, the
// PAGES list, and the clean-up. The seed runs once (in its own bun process, with a private TMPDIR).
//
// Note on dates: the story's bounds are checked as stated. With the committed fixtures, a single offset for every
// file cannot meet both "T4_BAG's newest date ≈ now − 1 h" and "newest gold within 2 h" (prices end
// 2026-11-20T11:12, T4_BAG sells at 10:07, gold ends 2026-11-19T23:00): the bounds below are the contract.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { connect, type Sql } from '../support/db.ts';
import { getSheet } from '../support/build-sheet.ts';
import { getGaps } from '../support/gaps.ts';
import { getRanking, rankedRow } from '../support/ranking.ts';
import {
  craftingCities,
  dataRunKinds,
  fetchPage,
  gitStatus,
  hasTestId,
  historyOf,
  itemCategory,
  leftInSeedTmp,
  newestGold,
  openUnder,
  pagesFor,
  recipeResourceIds,
  removeSeedTmp,
  runSeed,
  savedBuilds,
  showsGoldEmptyState,
  smallestHeadItemId,
  snapshots,
  startSeededApp,
  startTestDb,
  textOf,
  type PageEntry,
  type SeedRun,
  type TestDb,
} from '../support/e2e-seed.ts';

const HOUR = 3_600_000;
const MIN = 60_000;

let db: TestDb | undefined;
let sql: Sql | undefined;
let run: SeedRun | undefined;
let app: { baseUrl: string; stop: () => Promise<void> } | undefined;
let seedStart = 0;
let seedEnd = 0;

beforeAll(async () => {
  db = await startTestDb();
  seedStart = Date.now();
  run = await runSeed(db.url);
  seedEnd = Date.now();
  sql = connect(db.url);
  if (run.result) app = await startSeededApp(db.url);
}, 300_000);

afterAll(async () => {
  await app?.stop();
  await sql?.end({ timeout: 5 });
  await db?.stop();
  if (run) removeSeedTmp(run);
}, 60_000);

const seed = () => {
  if (!run?.result) throw new Error(`seedE2e did not resolve: ${run?.error || run?.output.slice(-2000)}`);
  return run.result;
};
const base = () => {
  if (!app) throw new Error('the app was not started (seedE2e did not resolve)');
  return app.baseUrl;
};
const ms = (d: Date | null | undefined) => (d ? new Date(d).getTime() : NaN);

test('given make build and a fresh migrated database, when seedE2e(url) resolves, then it returns T4_BAG, T4_LEATHER, two distinct 8-character build slugs and the category of T4_BAG', async () => {
  const r = seed();
  expect(r.itemId).toBe('T4_BAG');
  expect(r.craftItemId).toBe('T4_BAG');
  expect(r.intermediateId).toBe('T4_LEATHER');
  expect(r.buildSlugs).toHaveLength(2);
  for (const slug of r.buildSlugs) expect(slug).toMatch(/^[A-Za-z0-9]{8}$/);
  expect(r.buildSlugs[0]).not.toBe(r.buildSlugs[1]);
  const category = await itemCategory(sql!, 'T4_BAG');
  expect(typeof category).toBe('string');
  expect(r.category).toBe(category as string);
});

test('given the seeded database, when T4_BAG europe quality-1 snapshots are read, then all 8 locations have a row, the newest non-Black-Market sell date is now − 1 h ± 10 min and every Black Market date is now − 30 h ± 10 min', async () => {
  seed();
  const rows = await snapshots(sql!, 'T4_BAG', 'europe', 1);
  expect([...new Set(rows.map((r) => r.location))].sort()).toEqual(
    ['Black Market', 'Brecilien', 'Bridgewatch', 'Caerleon', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford'],
  );
  const newest = Math.max(
    ...rows.filter((r) => r.location !== 'Black Market').map((r) => ms(r.dates.sellPriceMin)).filter((t) => !isNaN(t)),
  );
  expect(newest).toBeGreaterThanOrEqual(seedStart - HOUR - 10 * MIN);
  expect(newest).toBeLessThanOrEqual(seedEnd - HOUR + 10 * MIN);
  const bmDates = rows
    .filter((r) => r.location === 'Black Market')
    .flatMap((r) => Object.values(r.dates))
    .filter((d): d is Date => d !== null)
    .map(ms);
  expect(bmDates.length).toBeGreaterThan(0);
  for (const t of bmDates) {
    expect(t).toBeGreaterThanOrEqual(seedStart - 30 * HOUR - 10 * MIN);
    expect(t).toBeLessThanOrEqual(seedEnd - 30 * HOUR + 10 * MIN);
  }
});

test("given the seeded database, when prices are read, then T4_CLOTH, T4_LEATHER and each resource of T4_LEATHER's variant-0 recipe have a quality-1 sell_price_min in each of the 7 crafting cities, dated within the last 2 h", async () => {
  seed();
  const cities = await craftingCities(sql!);
  expect(cities).toHaveLength(7);
  const resources = await recipeResourceIds(sql!, 'T4_LEATHER');
  expect(resources.length).toBeGreaterThan(0);
  const now = Date.now();
  const missing: string[] = [];
  for (const itemId of ['T4_CLOTH', 'T4_LEATHER', ...resources]) {
    const rows = await snapshots(sql!, itemId, 'europe', 1);
    for (const city of cities) {
      const fresh = rows.some(
        (r) =>
          r.location === city &&
          r.sellPriceMin !== null &&
          ms(r.dates.sellPriceMin) >= now - 2 * HOUR &&
          ms(r.dates.sellPriceMin) <= now + 10 * MIN,
      );
      if (!fresh) missing.push(`${itemId} / ${city}`);
    }
  }
  expect(missing).toEqual([]);
});

test('given the seeded database, when read, then price_history has T4_BAG at scales 1, 6 and 24 with the newest ts within 25 h, the newest gold is within 2 h, and data_runs has one collector and one import row', async () => {
  seed();
  const now = Date.now();
  const history = await historyOf(sql!, 'T4_BAG');
  expect(history.scales).toEqual(expect.arrayContaining([1, 6, 24]));
  expect(ms(history.newest)).toBeGreaterThanOrEqual(now - 25 * HOUR);
  expect(ms(history.newest)).toBeLessThanOrEqual(now + 10 * MIN);
  const gold = ms(await newestGold(sql!));
  expect(gold).toBeGreaterThanOrEqual(now - 2 * HOUR);
  expect(gold).toBeLessThanOrEqual(now + 10 * MIN);
  const kinds = await dataRunKinds(sql!);
  expect(kinds.collector).toBe(1);
  expect(kinds.import).toBe(1);
});

test('given the seeded database, when builds is read, then it has exactly E2E Alpha (mainhand, bag) and E2E Beta (mainhand, bag, head = the smallest head item id), every slot at quality 1', async () => {
  const r = seed();
  const builds = await savedBuilds(sql!);
  expect(builds).toHaveLength(2);
  const alpha = builds.find((b) => b.name === 'E2E Alpha');
  const beta = builds.find((b) => b.name === 'E2E Beta');
  expect(alpha?.slug).toBe(r.buildSlugs[0]);
  expect(beta?.slug).toBe(r.buildSlugs[1]);
  expect(alpha!.server).toBe('europe');
  expect(beta!.server).toBe('europe');
  expect(Object.keys(alpha!.slots).sort()).toEqual(['bag', 'mainhand']);
  expect(alpha!.slots.mainhand).toEqual({ itemId: 'T5_MAIN_SWORD', quality: 1 });
  expect(alpha!.slots.bag).toEqual({ itemId: 'T4_BAG', quality: 1 });
  expect(Object.keys(beta!.slots).sort()).toEqual(['bag', 'head', 'mainhand']);
  expect(beta!.slots.mainhand).toEqual({ itemId: 'T5_MAIN_SWORD', quality: 1 });
  expect(beta!.slots.bag).toEqual({ itemId: 'T4_BAG', quality: 1 });
  expect(beta!.slots.head).toEqual({ itemId: await smallestHeadItemId(sql!), quality: 1 });
});

describe('the app started with startApp on the seeded database', () => {
  test("when the alpha and beta sheets are requested for Caerleon, then alpha's cost.partial is false and beta's is true", async () => {
    const [alpha, beta] = seed().buildSlugs;
    const a = await getSheet(base(), alpha, '?city=Caerleon');
    const b = await getSheet(base(), beta, '?city=Caerleon');
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body?.cost?.partial).toBe(false);
    expect(b.body?.cost?.partial).toBe(true);
  });

  test('when GET /api/prices/gaps?item=T4_BAG is requested, then it answers 200 with total ≥ 1', async () => {
    seed();
    const r = await getGaps(base(), 'item=T4_BAG');
    expect(r.status).toBe(200);
    expect(r.body?.total).toBeGreaterThanOrEqual(1);
  });

  test('when the ranking of the seed category is requested for Martlock, then T4_BAG has a non-null profitPerBatch', async () => {
    const s = seed();
    const r = await getRanking(base(), { category: s.category, craftCity: 'Martlock' });
    expect(r.status).toBe(200);
    const bag = rankedRow(r, 'T4_BAG');
    expect(bag).toBeDefined();
    expect(typeof bag!.profitPerBatch).toBe('number');
  });

  test('when GET /en/craft?item=T4_BAG&craftCity=Martlock is requested, then the page shows craft-profit with a number', async () => {
    seed();
    const page = await fetchPage(base(), '/en/craft?item=T4_BAG&craftCity=Martlock');
    expect(page.status).toBe(200);
    expect(textOf(page, 'craft-profit') ?? '').toMatch(/\d/);
  });

  test("when PAGES(seed) is listed, then it has exactly the 12 pages of docs/ui.md's page list with their paths and testids", async () => {
    const s = seed();
    const [alpha, beta] = s.buildSlugs;
    const pages = await pagesFor(s);
    expect(pages).toHaveLength(12);
    const byName = Object.fromEntries(pages.map((p) => [p.name, { path: p.path, testid: p.testid }]));
    expect(byName).toEqual({
      home: { path: '/', testid: 'home-card-armory' },
      about: { path: '/about', testid: 'about-sources' },
      market: { path: '/market?q=bag', testid: 'market-results' },
      gold: { path: '/market/gold', testid: 'market-gold-chart' },
      routes: { path: '/market/routes?kind=item&q=T4_BAG', testid: 'routes-table' },
      item: { path: '/market/T4_BAG', testid: 'market-price-table' },
      craft: { path: '/craft?item=T4_BAG&craftCity=Martlock&craft=T4_LEATHER', testid: 'craft-result' },
      ranking: { path: `/craft/ranking?category=${s.category}&craftCity=Martlock`, testid: 'ranking-table' },
      builds: { path: '/builds', testid: 'builds-new' },
      editor: { path: '/builds/new?pick=mainhand', testid: 'build-slot-search' },
      'saved build': { path: `/builds/${alpha}`, testid: 'build-ip' },
      compare: { path: `/builds/compare?ids=${alpha},${beta}`, testid: 'compare-column' },
    });
  });

  for (const lang of ['en', 'fr'] as const) {
    test(`when each PAGES(seed) path is requested under /${lang}, then it answers 200 and its HTML holds the entry's data-testid (gold: or its empty state)`, async () => {
      const pages: PageEntry[] = await pagesFor(seed());
      const failures: string[] = [];
      for (const entry of pages) {
        const page = await openUnder(base(), lang, entry.path);
        const shown =
          hasTestId(page, entry.testid) || (entry.path === '/market/gold' && showsGoldEmptyState(page, lang));
        if (page.status !== 200 || !shown) failures.push(`${entry.name} ${entry.path}: ${page.status}, ${entry.testid} ${shown ? 'shown' : 'missing'}`);
      }
      expect(failures).toEqual([]);
    });
  }
});

test('given the seed has run, when git status --porcelain tests/fixtures runs, then it prints nothing and the seed left nothing in its temp dir', () => {
  seed();
  expect(gitStatus('tests/fixtures')).toBe('');
  expect(leftInSeedTmp(run!)).toEqual([]);
});
