// Axe audits of the crafting pages in a real browser (1280x800): actions and reads only, the expectation (zero
// violations) stays in the frozen tests. Only 127.0.0.1 is contacted: other hosts (item icons) are aborted.
import { createRequire } from 'node:module';
import { formatViolations, runAxe } from '../../support/a11y.ts';

type Pg = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function startAuditBrowser() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] });
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const page: Pg = await context.newPage();
  page.setDefaultTimeout(20000);
  page.setDefaultNavigationTimeout(30000);
  await page.route('**/*', (route: any) => {
    const u = new URL(route.request().url());
    return /^(https?|wss?):$/.test(u.protocol) && u.hostname !== '127.0.0.1' ? route.abort() : route.continue();
  });
  return {
    /** Opens `base + path`, waits for `testid` and hydration, runs axe. Returns the formatted violations ('' = none). */
    audit: async (base: string, path: string, testid: string): Promise<string> => {
      const response = await page.goto(base + path);
      if (response.status() !== 200) return `status ${response.status()} on ${path}`;
      await page.getByTestId(testid).first().waitFor();
      await page.waitForSelector('body[data-hydrated="true"]', { state: 'attached' });
      return formatViolations(await runAxe(page));
    },
    close: () => browser.close(),
  };
}

/** A database URL on a port that refuses connections. */
export async function closedDatabaseUrl(): Promise<string> {
  const { createServer } = await import('node:net');
  const port = await new Promise<number>((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const p = (s.address() as { port: number }).port;
      s.close(() => resolve(p));
    });
  });
  return `postgres://albion:albion@127.0.0.1:${port}/albion`;
}
