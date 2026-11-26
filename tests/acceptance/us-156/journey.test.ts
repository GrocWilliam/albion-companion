// #156: the Forge journey (docs/prd.md journey 3) on the seedE2e app, in a browser at 1280×800, plus the e2e file.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { connect, type Sql } from '../support/db.ts';
import { evaluateCraftOverHttp, latestConstantDate, treeChild } from '../support/craft-api.ts';
import { displayName, formatted } from '../support/craft-page.ts';
import { JOURNEY, startJourneyBrowser, type Journey } from '../support/craft-journey.ts';
import { recipeResourceIds, removeSeedTmp, runSeed, startSeededApp, startTestDb, type SeedRun, type TestDb } from '../support/e2e-seed.ts';
import { ROOT } from '../support/repo.ts';

const E2E_FILE = 'tests/e2e/journey-craft.e2e.test.ts';

let db: TestDb | undefined;
let sql: Sql;
let run: SeedRun;
let app: { baseUrl: string; stop: () => Promise<void> };
let browser: Awaited<ReturnType<typeof startJourneyBrowser>>;
let intermediate = 'T4_LEATHER';
let names: { leather: string; resources: string[] };
const open: Journey[] = [];

async function visitor(): Promise<Journey> {
  const j = await browser.journey();
  open.push(j);
  return j;
}
/** The form journey, then the toggle of T4_LEATHER. */
async function toggledView(): Promise<Journey> {
  const j = await visitor();
  await j.open(`${app.baseUrl}/en/craft`);
  await j.toggleIntermediate(names.leather);
  return j;
}
const api = async (craft: boolean) => {
  const r = await evaluateCraftOverHttp(app.baseUrl, {
    itemId: JOURNEY.item,
    batches: 10,
    craftCity: JOURNEY.city,
    premium: true,
    choices: craft ? { [intermediate]: 'craft' } : {},
    server: 'europe',
  });
  expect(r.status).toBe(200);
  return r.body;
};
/** Page money text without its sign. */
const unsigned = (s: string) => s.replace(/^[+\-−▲▼\s]+/, '').replace(/\s*(gain|loss)$/i, '');

beforeAll(async () => {
  db = await startTestDb();
  run = await runSeed(db.url);
  if (!run.result) throw new Error('seedE2e failed: ' + run.error);
  intermediate = run.result.intermediateId;
  sql = connect(db.url);
  app = await startSeededApp(db.url);
  browser = await startJourneyBrowser();
  names = {
    leather: await displayName(sql, intermediate, 'en'),
    resources: await Promise.all((await recipeResourceIds(sql, intermediate)).map((id) => displayName(sql, id, 'en'))),
  };
}, 300_000);

afterAll(async () => {
  for (const j of open) await j.close().catch(() => {});
  await browser?.close();
  await app?.stop();
  await sql?.end({ timeout: 5 });
  await db?.stop();
  if (run) removeSeedTmp(run);
}, 60_000);

describe('the Forge journey', () => {
  test('the form of T4_BAG, 10 batches, Martlock, premium puts the view in the URL and shows profit, margin and T4_LEATHER bought', async () => {
    const j = await visitor();
    await j.open(`${app.baseUrl}/en/craft`);
    await j.fillAndSubmit();
    const q = j.url().searchParams;
    expect(j.url().pathname).toBe('/en/craft');
    expect(q.get('item')).toBe('T4_BAG');
    expect(q.get('batches')).toBe('10');
    expect(q.get('craftCity')).toBe('Martlock');
    expect(q.get('premium')).toBe('1');
    expect(await j.text('craft-profit')).toMatch(/\d/);
    expect(await j.text('craft-margin')).toMatch(/\d/);
    const tree = await j.text('craft-tree');
    expect(tree).toContain(names.leather);
    // Bought: no children under it, and its toggle offers to craft it (craft= with the id).
    expect(await j.childrenOf(names.leather)).toEqual([]);
    expect(new URL((await j.toggleHref(names.leather)) ?? '', 'http://x.test').searchParams.get('craft')).toBe(intermediate);
  });

  test('toggling T4_LEATHER to craft shows its resources under it and in the shopping list, each with one cheapest city', async () => {
    const j = await toggledView();
    expect(j.url().searchParams.get('craft')).toBe('T4_LEATHER');
    const children = await j.childrenOf(names.leather);
    expect(names.resources.length).toBeGreaterThan(0);
    for (const r of names.resources) expect(children).toContain(r);
    const rows = await j.shoppingRows();
    for (const r of names.resources) expect(rows.map((x) => x.name)).toContain(r);
    expect(rows.map((x) => x.name)).not.toContain(names.leather);
    for (const r of names.resources) {
      const row = rows.find((x) => x.name === r)!;
      expect(row.text.match(/Cheapest/g)?.length).toBe(1);
    }
  });

  test('craft-profit equals the profit per batch of POST /api/craft/evaluate, and the leather node costs its recipe, not its Martlock price', async () => {
    const j = await toggledView();
    const body = await api(true);
    const profit: number = body.perBatch.profit;
    const shown = await j.text('craft-profit');
    expect(unsigned(shown)).toBe(formatted(Math.abs(profit), 'en'));
    expect(/^-|−/.test(shown)).toBe(profit < 0);
    const node = treeChild(body, intermediate)!;
    expect(node.mode).toBe('craft');
    const [m] = await sql`select sell_price_min as p from price_snapshots where item_id = ${intermediate} and location_id = 'Martlock' and quality = 1 and server = 'europe'`;
    expect(m).toBeDefined();
    const unit: number = (node as any).unitCost;
    expect(unit).not.toBe(Number(m.p));
    const line = await j.nodeLine(names.leather);
    expect(line).toContain(formatted(unit, 'en'));
    expect(line).not.toContain(formatted(Number(m.p), 'en'));
  });

  test('the URL opened in a new context shows the same profit, margin and tree; the constants version is the About page one', async () => {
    const first = await toggledView();
    const expected = {
      profit: await first.text('craft-profit'),
      margin: await first.text('craft-margin'),
      tree: await first.text('craft-tree'),
    };
    const second = await visitor();
    await second.open(first.url().toString());
    expect(await second.text('craft-profit')).toBe(expected.profit);
    expect(await second.text('craft-margin')).toBe(expected.margin);
    expect(await second.text('craft-tree')).toBe(expected.tree);

    const version = (await second.text('craft-constants-version')).match(/\d{4}-\d{2}-\d{2}/)?.[0];
    expect(version).toBeDefined();
    await second.open(`${app.baseUrl}/en/about`);
    expect((await second.text('about-constants-version')).match(/\d{4}-\d{2}-\d{2}/)?.[0]).toBe(version!);
    expect(version).toBe(await latestConstantDate(sql));
  });

  test('switching to FR goes to /fr/craft with the same query and a French-formatted profit', async () => {
    const j = await toggledView();
    const before = j.url();
    await j.switchLang();
    await j.waitForUrl((u) => u.pathname === '/fr/craft');
    const after = j.url();
    expect([...after.searchParams].sort()).toEqual([...before.searchParams].sort());
    const body = await api(true);
    const shown = await j.text('craft-profit');
    expect(unsigned(shown)).toBe(formatted(Math.abs(body.perBatch.profit), 'fr'));
  });
});

describe('the e2e file', () => {
  test('tests/e2e/journey-craft.e2e.test.ts exists, names only 127.0.0.1 hosts, and passes', () => {
    expect(existsSync(`${ROOT}/${E2E_FILE}`)).toBe(true);
    const src = readFileSync(`${ROOT}/${E2E_FILE}`, 'utf8');
    for (const m of src.matchAll(/https?:\/\/([^/\s'"`:$]+)/g)) expect(m[1]).toBe('127.0.0.1');
    const r = spawnSync('bun', ['test', '--timeout', '180000', E2E_FILE], { cwd: ROOT, encoding: 'utf8', timeout: 400_000 });
    if (r.status !== 0) console.log((r.stdout ?? '') + (r.stderr ?? ''));
    expect(r.status).toBe(0);
  }, 420_000);
});
