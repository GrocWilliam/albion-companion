// #156: the Forge journey in a browser (1280×800, EN) on the seedE2e app. Actions and reads only: the expected values
// stay in the frozen tests.
import { createRequire } from 'node:module';

const clean = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();

export const JOURNEY = { item: 'T4_BAG', batches: '10', city: 'Martlock' } as const;

export type Journey = {
  /** Opens a path (or full URL) and waits until the page has hydrated. */
  open: (pathOrUrl: string) => Promise<void>;
  /** Fills the Forge form of the story (T4_BAG, 10 batches, Martlock, premium) and submits it. */
  fillAndSubmit: () => Promise<void>;
  /** The form journey, then a click on the toggle of the given intermediate. */
  toggleIntermediate: (name: string) => Promise<void>;
  url: () => URL;
  waitForUrl: (test: (u: URL) => boolean) => Promise<void>;
  text: (testid: string) => Promise<string>;
  /** Names of the nodes of the craft tree, children of the node called `name` (empty when it has none). */
  childrenOf: (name: string) => Promise<string[]>;
  /** The text of the node called `name` (its own line, not its children). */
  nodeLine: (name: string) => Promise<string>;
  /** hrefs of the toggle links, by node name. */
  toggleHref: (name: string) => Promise<string | null>;
  /** Shopping list rows: first cell text, and the full text of the row. */
  shoppingRows: () => Promise<{ name: string; text: string }[]>;
  switchLang: () => Promise<void>;
  close: () => Promise<void>;
};

export async function startJourneyBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function journey(): Promise<Journey> {
    const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    const hydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached', timeout: 10_000 });
    const self: Journey = {
      open: async (p) => {
        await page.goto(p);
        await hydrated();
      },
      fillAndSubmit: async () => {
        await tid('craft-item-input').fill(JOURNEY.item);
        await tid('craft-batches').fill(JOURNEY.batches);
        await tid('craft-city-select').selectOption(JOURNEY.city);
        await tid('craft-premium').check();
        await tid('craft-item-input').press('Enter');
        await page.waitForURL((u: URL) => u.searchParams.get('item') === JOURNEY.item);
        await tid('craft-result').waitFor();
      },
      toggleIntermediate: async (name) => {
        await self.fillAndSubmit();
        await hydrated();
        const nodes = page.locator('[data-testid="craft-tree"] li').filter({ has: page.locator('> div > span:first-child', { hasText: new RegExp(`^\\s*${name}\\s*$`) }) });
        await nodes.first().locator('> div [data-testid="craft-tree-toggle"]').click();
        await page.waitForURL((u: URL) => u.searchParams.has('craft'));
        await tid('craft-result').waitFor();
      },
      url: () => new URL(page.url()),
      waitForUrl: (t) => page.waitForURL(t),
      text: async (id) => clean(await tid(id).innerText()),
      childrenOf: (name) =>
        page.evaluate((n: string) => {
          const lis = [...document.querySelectorAll('[data-testid="craft-tree"] li')];
          const own = (li: Element) => li.querySelector(':scope > div > span')?.textContent?.trim();
          const node = lis.find((li) => own(li) === n);
          return node ? [...node.querySelectorAll(':scope > ul > li')].map((li) => own(li) ?? '') : [];
        }, name),
      nodeLine: (name) =>
        page.evaluate((n: string) => {
          const lis = [...document.querySelectorAll('[data-testid="craft-tree"] li')];
          const node = lis.find((li) => li.querySelector(':scope > div > span')?.textContent?.trim() === n);
          return (node?.querySelector(':scope > div')?.textContent ?? '').replace(/[\s  ]+/g, ' ').trim();
        }, name),
      toggleHref: (name) =>
        page.evaluate((n: string) => {
          const lis = [...document.querySelectorAll('[data-testid="craft-tree"] li')];
          const node = lis.find((li) => li.querySelector(':scope > div > span')?.textContent?.trim() === n);
          return node?.querySelector(':scope > div [data-testid="craft-tree-toggle"]')?.getAttribute('href') ?? null;
        }, name),
      shoppingRows: () =>
        page.evaluate(() =>
          [...document.querySelectorAll('[data-testid="craft-shopping-list"] tbody tr')].map((tr) => ({
            name: (tr.querySelector('td')?.textContent ?? '').trim(),
            text: (tr.textContent ?? '').replace(/[\s  ]+/g, ' ').trim(),
          })),
        ),
      switchLang: async () => {
        await tid('header-lang-switch').click();
      },
      close: () => context.close(),
    };
    return self;
  }
  return { journey, close: () => browser.close() };
}
