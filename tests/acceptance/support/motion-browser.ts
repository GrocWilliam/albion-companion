// A reduced-motion browser for the #150 criteria (playwright-core from $PLAYWRIGHT_DIR, Chromium from $CHROMIUM_PATH).
// Actions and reads only: the expected values stay in the frozen tests. Tests never call the network: anything
// leaving 127.0.0.1 is aborted (item icons come from a CDN).
import { createRequire } from 'node:module';
import { longMotions, type Motion } from '../../support/motion.ts';

type Pg = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export type MotionVisitor = {
  /** Opens a path of the app and waits for the root layout to hydrate. */
  open: (path: string) => Promise<void>;
  /** Waits until an element with this data-testid is attached. */
  waitForTestId: (testid: string) => Promise<void>;
  /** Focuses the first header link (keyboard-style focus). */
  focusHeaderMarket: () => Promise<void>;
  /** Moves the pointer over the element with this data-testid. */
  hover: (testid: string) => Promise<void>;
  /** The running transitions and animations of the page right now (the frozen check reads them). */
  motionsNow: () => Promise<Motion[]>;
  /** Holds every /api/prices/history request open; resolves once the item page has shown its loading skeleton. */
  holdHistoryRequest: () => Promise<void>;
  /** Waits until the loading skeleton of the item's history chart is attached. */
  waitForHistorySkeleton: () => Promise<void>;
  close: () => Promise<void>;
};

export type MotionBrowser = {
  /** A fresh context with the given reduced-motion preference, EN, a page with the repo's timeouts. */
  visitor: (reducedMotion: 'reduce' | 'no-preference') => Promise<MotionVisitor>;
  close: () => Promise<void>;
};

/** Starts one browser (one per test file) against the running app at `base`. */
export async function startMotionBrowser(base: string): Promise<MotionBrowser> {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  return {
    visitor: async (reducedMotion) => {
      const context = await browser.newContext({ locale: 'en-US', reducedMotion });
      const page: Pg = await context.newPage();
      page.setDefaultTimeout(5000);
      page.setDefaultNavigationTimeout(10000);
      void page.route('**/*', (route: Pg) => {
        const u = new URL(route.request().url());
        if (!/^https?:$/.test(u.protocol) || u.hostname === '127.0.0.1') return route.continue();
        return route.abort();
      });
      const tid = (id: string) => page.getByTestId(id);
      const waitHydrated = () => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
      return {
        open: async (path) => {
          await page.goto(base + path);
          await waitHydrated();
        },
        waitForTestId: async (testid) => {
          await tid(testid).first().waitFor({ state: 'attached' });
        },
        focusHeaderMarket: async () => {
          await tid('header-nav-market').focus();
        },
        hover: async (testid) => {
          await tid(testid).hover();
        },
        motionsNow: () => longMotions(page),
        holdHistoryRequest: async () => {
          // Registered after the general route, so it wins for this URL; the handler never continues the request.
          void page.route('**/api/prices/history**', () => {});
        },
        waitForHistorySkeleton: async () => {
          await tid('market-history-chart').getByRole('status').waitFor({ state: 'attached' });
        },
        close: () => context.close(),
      };
    },
    close: () => browser.close(),
  };
}
