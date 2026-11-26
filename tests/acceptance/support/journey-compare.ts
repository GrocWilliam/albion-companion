// The Armory journey in a real browser (compose, save, compare) on a seedE2e database: actions and reads only, the
// expected values stay in the frozen tests. Records every request the browser makes, to check none leaves 127.0.0.1.
import { createRequire } from 'node:module';

export type Journey = ReturnType<typeof makeJourney>;
type Pg = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const norm = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();

export async function startJourneyBrowser(base: string) {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  return {
    /** A fresh visitor: 1280x800, EN, empty localStorage. */
    visitor: async () => {
      const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
      const page = await context.newPage();
      page.setDefaultTimeout(5000);
      page.setDefaultNavigationTimeout(10000);
      return makeJourney(base, context, page);
    },
    close: () => browser.close(),
  };
}

function makeJourney(base: string, context: { close: () => Promise<void> }, page: Pg) {
  const tid = (id: string) => page.getByTestId(id);
  // Tests never call the network: anything leaving 127.0.0.1 is recorded, then aborted (item icons come from a CDN).
  const hosts = new Set<string>();
  const iconHosts = new Set<string>();
  void page.route('**/*', (route: any) => {
    const req = route.request();
    const u = new URL(req.url());
    if (!/^(https?|wss?):$/.test(u.protocol) || u.hostname === '127.0.0.1') return route.continue();
    (req.resourceType() === 'image' ? iconHosts : hosts).add(u.hostname);
    return route.abort();
  });
  const hydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
  const url = () => new URL(page.url());
  const cells = async (rowLabel: string) => {
    const rows = (await tid('compare-row').evaluateAll((els: Element[]) =>
      els.map((row) => ({
        label: row.querySelector('th')?.textContent ?? '',
        cells: Array.from(row.querySelectorAll('td')).map((td) => ({
          text: td.textContent ?? '',
          diff: td.querySelector('[data-testid="compare-diff"]')?.textContent ?? null,
          best: td.querySelector('[data-testid="compare-best"]') !== null,
        })),
      })),
    )) as { label: string; cells: { text: string; diff: string | null; best: boolean }[] }[];
    const row = rows.find((r) => norm(r.label).startsWith(rowLabel));
    if (!row) throw new Error(`no compare row labelled ${rowLabel}: ${rows.map((r) => norm(r.label)).join(' | ')}`);
    return row.cells.map((c) => ({ text: norm(c.text), diff: c.diff === null ? null : norm(c.diff), best: c.best }));
  };
  return {
    /** Hostnames other than 127.0.0.1 requested so far, apart from images (item icons, aborted). */
    foreignHosts: () => [...hosts],
    open: async (path: string) => {
      await page.goto(base + path);
      await hydrated();
    },
    path: () => url().pathname + url().search,
    origin: () => url().origin,
    waitForPath: (path: string) => page.waitForURL((u: URL) => u.pathname + u.search === path),
    waitForPathMatching: (re: RegExp) => page.waitForURL((u: URL) => re.test(u.pathname + u.search)),
    clickNewBuild: () => tid('builds-new').click(),
    clickSlot: (slot: string) => tid(`build-slot-${slot}`).click(),
    /** Types in the slot search form and submits it. */
    searchSlot: async (text: string) => {
      const search = tid('build-slot-search');
      await search.locator('input[name="pq"]').fill(text);
      await search.locator('button[type="submit"]').click();
      await page.waitForURL((u: URL) => u.searchParams.get('pq') === text);
      await hydrated();
    },
    /** Clicks the search result whose link fills the slot with exactly this item id (any quality). */
    clickResult: async (itemId: string) => {
      const hrefs = (await tid('build-search-result').evaluateAll((els: Element[]) =>
        els.map((e) => e.getAttribute('href') ?? ''),
      )) as string[];
      const idx = hrefs.findIndex((h) =>
        [...new URL(h, 'http://x.test').searchParams.values()].some((v) => v.split(':')[0] === itemId),
      );
      if (idx < 0) throw new Error(`no search result for ${itemId}: ${hrefs.join(' ')}`);
      await tid('build-search-result').nth(idx).click();
    },
    /** Waits until the slot shows a filled item (its quality select exists). */
    waitForQualitySelect: () => tid('build-quality-select').first().waitFor(),
    setQuality: (q: number) => tid('build-quality-select').first().selectOption(String(q)),
    nameBuild: (name: string) => tid('build-name-input').fill(name),
    clickSave: () => tid('build-save').locator('button[type="submit"]').click(),
    /** Waits until the saved page has hydrated and remembered the build in this browser (localStorage). */
    waitForRemembered: async (slug: string) => {
      await tid('build-share-link').waitFor();
      await hydrated();
      await page.waitForFunction(
        (sl: string) => (localStorage.getItem('ac.savedBuilds') ?? '').includes(sl),
        slug,
      );
    },
    shareLink: async () => norm((await tid('build-share-link').innerText()) as string),
    savedListTexts: async () =>
      ((await tid('builds-saved-item').evaluateAll((els: Element[]) => els.map((e) => e.textContent ?? ''))) as string[]).map(
        norm,
      ),
    waitForSavedItems: () => tid('builds-saved-item').first().waitFor(),
    waitForColumns: () => tid('compare-column').first().waitFor(),
    columns: async () =>
      (await tid('compare-column').evaluateAll((els: Element[]) =>
        els.map((e) => ({ text: e.textContent ?? '', href: e.querySelector('a')?.getAttribute('href') ?? null })),
      )) as { text: string; href: string | null }[],
    /** The cells of the compare row whose label starts with `rowLabel`: text, diff text, best mark. */
    row: cells,
    clickLangSwitch: async () => {
      await hydrated();
      await tid('header-lang-switch').click();
    },
    close: () => context.close(),
  };
}
