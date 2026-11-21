// A real browser on the running app (playwright-core from $PLAYWRIGHT_DIR, Chromium from $CHROMIUM_PATH).
// Actions and reads only: the expected values stay in the frozen tests.
import { createRequire } from 'node:module';
import { baseUrl } from './app.ts';

export type Visitor = {
  open: (path: string) => Promise<void>;
  reload: () => Promise<void>;
  path: () => string;
  clickLangSwitch: () => Promise<void>;
  waitForPath: (path: string) => Promise<void>;
  headerText: (testid: string) => Promise<string>;
  chooseServer: (value: string) => Promise<void>;
  shownServer: () => Promise<string>;
  cookie: (name: string) => Promise<string | undefined>;
  /** data-testids of the focused elements while pressing Tab `presses` times from the top of the page. */
  tabStops: (presses: number) => Promise<string[]>;
  /** Visible text of the element with this data-testid, whitespace (incl. U+00A0, U+202F) collapsed and trimmed. */
  textOf: (testid: string) => Promise<string>;
  /** href attributes of the links inside the element with this data-testid. */
  hrefsIn: (testid: string) => Promise<string[]>;
  /** Clicks the element with this data-testid. */
  click: (testid: string) => Promise<void>;
  close: () => Promise<void>;
};

/** Starts one browser (one per test file) and returns a function opening a fresh visitor (clean cookies). */
export async function startBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  async function visitor(): Promise<Visitor> {
    const context = await browser.newContext({ locale: 'en-US' });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.setDefaultNavigationTimeout(10000);
    const tid = (id: string) => page.getByTestId(id);
    return {
      open: async (path) => void (await page.goto(baseUrl() + path)),
      reload: async () => void (await page.reload()),
      path: () => {
        const u = new URL(page.url());
        return u.pathname + u.search;
      },
      clickLangSwitch: () => tid('header-lang-switch').click(),
      waitForPath: (path) => page.waitForURL((u: URL) => u.pathname + u.search === path),
      headerText: async (id) => (await tid(id).innerText()).trim(),
      chooseServer: async (value) => void (await tid('header-server-select').selectOption(value)),
      shownServer: () => tid('header-server-select').inputValue(),
      cookie: async (name) => (await context.cookies()).find((c: { name: string }) => c.name === name)?.value,
      tabStops: async (presses) => {
        const seen: string[] = [];
        for (let i = 0; i < presses; i++) {
          await page.keyboard.press('Tab');
          seen.push(await page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? ''));
        }
        return seen;
      },
      textOf: async (id) => ((await tid(id).innerText()) as string).replace(/\s+/g, ' ').trim(),
      hrefsIn: (id) =>
        tid(id)
          .locator('a')
          .evaluateAll((els: Element[]) => els.map((e) => e.getAttribute('href') ?? '')) as Promise<string[]>,
      click: async (id) => void (await tid(id).click()),
      close: () => context.close(),
    };
  }
  return { visitor, close: () => browser.close() };
}
