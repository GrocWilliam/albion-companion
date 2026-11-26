// Journey 3 of docs/prd.md (Forge) on the built app with a seedE2e database. Only 127.0.0.1 is contacted.
import { existsSync } from 'node:fs';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { startTestDb, type TestDb } from '../../scripts/test-db';
import { startApp, type App } from '../support/app';
import { launchBrowser, type Browser, type Page } from '../support/browser';
import { COLLECTOR_BIN, seedE2e, type SeedResult } from '../support/seed';

// seedE2e runs one build/collector pass: without collector/go.mod (a clean copy in us-3) there is no binary.
const HAS_COLLECTOR = existsSync(COLLECTOR_BIN);
const ITEM = 'T4_BAG';
let db: TestDb;
let app: App;
let browser: Browser;
let seed: SeedResult;
const names: Record<string, string> = {};

beforeAll(async () => {
  if (!HAS_COLLECTOR) return;
  db = await startTestDb();
  seed = await seedE2e(db.url);
  app = await startApp({ databaseUrl: db.url });
  browser = await launchBrowser();
  for (const id of [seed.intermediateId]) {
    const sheet = (await (await fetch(`${app.baseUrl}/api/items/${id}?lang=en`)).json()) as { name: string };
    names[id] = sheet.name;
  }
}, 240_000);

afterAll(async () => {
  await browser?.close();
  await app?.stop();
  await db?.stop();
}, 60_000);

const clean = (s: string) => s.replace(/[\s\u00a0\u202f]+/g, ' ').trim();

async function open(url: string): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(url);
  await page.getByTestId('header-lang-switch').waitFor();
  await page.evaluate(
    `new Promise(r => { const t = () => document.body.dataset.hydrated === 'true' ? r(true) : setTimeout(t, 50); t(); })` as unknown as () => unknown,
  );
  return { page, close: () => context.close() };
}

const text = async (page: Page, id: string) => clean(await page.getByTestId(id).innerText());
/** Own text of the first span of the tree nodes, and the children of the node called `name`. */
const childrenOf = (page: Page, name: string) =>
  page.evaluate(
    `(() => {
    const own = (li) => li.querySelector(':scope > div > span')?.textContent?.trim();
    const lis = [...document.querySelectorAll('[data-testid="craft-tree"] li')];
    const node = lis.find((li) => own(li) === ${JSON.stringify(name)});
    return node ? [...node.querySelectorAll(':scope > ul > li')].map((li) => own(li) ?? '') : null;
  })()` as unknown as () => string[] | null,
  );
const nodeLine = (page: Page, name: string) =>
  page.evaluate(
    `(() => {
    const own = (li) => li.querySelector(':scope > div > span')?.textContent?.trim();
    const lis = [...document.querySelectorAll('[data-testid="craft-tree"] li')];
    const node = lis.find((li) => own(li) === ${JSON.stringify(name)});
    return (node?.querySelector(':scope > div')?.textContent ?? '').replace(/[\\s\\u00a0\\u202f]+/g, ' ').trim();
  })()` as unknown as () => string,
  );
const shopping = (page: Page) =>
  page.evaluate(
    `[...document.querySelectorAll('[data-testid="craft-shopping-list"] tbody tr')].map((tr) => ({
    name: (tr.querySelector('td')?.textContent ?? '').trim(),
    cheapest: (tr.textContent ?? '').match(/Cheapest/g)?.length ?? 0,
  }))` as unknown as () => { name: string; cheapest: number }[],
  );

async function submitForm(page: Page) {
  await page.getByTestId('craft-item-input').fill(ITEM);
  await page.getByTestId('craft-batches').fill('10');
  await page.getByTestId('craft-city-select').selectOption('Martlock');
  await page.evaluate(
    `(() => { const c = document.querySelector('[data-testid="craft-premium"]'); c.checked = true; })()` as unknown as () => unknown,
  );
  await page.getByTestId('craft-item-input').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => u.searchParams.get('item') === ITEM);
  await page.getByTestId('craft-result').waitFor();
}

test.skipIf(!HAS_COLLECTOR)(
  'the Forge journey: form, toggle, API parity, shareable URL, FR',
  async () => {
    const leather = seed.intermediateId;
    const { page, close } = await open(`${app.baseUrl}/en/craft`);
    const extra: (() => Promise<void>)[] = [close];
    try {
      await submitForm(page);
      const q = new URL(page.url()).searchParams;
      expect(q.get('item')).toBe(ITEM);
      expect(q.get('batches')).toBe('10');
      expect(q.get('craftCity')).toBe('Martlock');
      expect(q.get('premium')).toBe('1');
      expect(await text(page, 'craft-profit')).toMatch(/\d/);
      expect(await text(page, 'craft-margin')).toMatch(/\d/);
      expect(await text(page, 'craft-tree')).toContain(names[leather]);
      expect(await childrenOf(page, names[leather])).toEqual([]);

      // Toggle T4_LEATHER to craft.
      await page.evaluate(
        `(() => { const own = (li) => li.querySelector(':scope > div > span')?.textContent?.trim();
        const li = [...document.querySelectorAll('[data-testid="craft-tree"] li')].find((l) => own(l) === ${JSON.stringify(names[leather])});
        li.querySelector(':scope > div [data-testid="craft-tree-toggle"]').click(); })()` as unknown as () => unknown,
      );
      await page.waitForURL((u) => u.searchParams.has('craft'));
      await page.getByTestId('craft-result').waitFor();
      expect(new URL(page.url()).searchParams.get('craft')).toBe(leather);
      const children = (await childrenOf(page, names[leather])) ?? [];
      expect(children.length).toBeGreaterThan(0);
      const rows = await shopping(page);
      for (const c of children) expect(rows.find((r) => r.name === c)?.cheapest).toBe(1);
      expect(rows.map((r) => r.name)).not.toContain(names[leather]);

      // The numbers are those of the API.
      const res = await fetch(`${app.baseUrl}/api/craft/evaluate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          itemId: ITEM,
          batches: 10,
          craftCity: 'Martlock',
          premium: true,
          choices: { [leather]: 'craft' },
          server: 'europe',
        }),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        perBatch: { profit: number };
        tree: { children: { itemId: string; unitCost: number; mode: string }[] };
      };
      const fmt = (lang: string) =>
        new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          .format(Math.abs(body.perBatch.profit))
          .replace(/[\s\u00a0\u202f]+/g, ' ');
      expect(await text(page, 'craft-profit')).toContain(fmt('en'));
      const node = body.tree.children.find((c) => c.itemId === leather)!;
      expect(node.mode).toBe('craft');
      expect(await nodeLine(page, names[leather])).toContain(
        new Intl.NumberFormat('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(node.unitCost),
      );

      // The URL carries the view.
      const view = page.url();
      const expected = [
        await text(page, 'craft-profit'),
        await text(page, 'craft-margin'),
        await text(page, 'craft-tree'),
      ];
      const second = await open(view);
      extra.push(second.close);
      expect([
        await text(second.page, 'craft-profit'),
        await text(second.page, 'craft-margin'),
        await text(second.page, 'craft-tree'),
      ]).toEqual(expected);
      const version = (await text(second.page, 'craft-constants-version')).match(/\d{4}-\d{2}-\d{2}/)?.[0];
      expect(version).toBeDefined();
      await second.page.goto(`${app.baseUrl}/en/about`);
      expect((await text(second.page, 'about-constants-version')).match(/\d{4}-\d{2}-\d{2}/)?.[0]).toBe(version);

      // FR.
      const before = [...new URL(page.url()).searchParams].sort();
      await page.getByTestId('header-lang-switch').click();
      await page.waitForURL((u) => u.pathname === '/fr/craft');
      expect([...new URL(page.url()).searchParams].sort()).toEqual(before);
      await page.getByTestId('craft-profit').waitFor();
      expect(await text(page, 'craft-profit')).toContain(fmt('fr'));
    } finally {
      for (const f of extra) await f();
    }
  },
  120_000,
);
