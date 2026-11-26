// Axe audits of the Armory pages on a seedE2e app (#147): open a page, optionally store saved builds, run axe.
// Actions and reads only: the expected values (no violation) stay in the frozen tests.
import { launchBrowser, type Browser } from '../../support/browser.ts';
import { formatViolations, runAxe, type AxeViolation } from '../../support/a11y.ts';
import { startApp, type App } from '../../support/app.ts';
import { seedE2e, type SeedResult } from '../../support/seed.ts';
import { PAGES } from '../../support/pages.ts';
import { startTestDb, type TestDb } from '../../../scripts/test-db.ts';

export { formatViolations };
export type { AxeViolation };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type P = any;

export type Armory = { db: TestDb; app: App; browser: Browser; seed: SeedResult };

export async function startArmory(): Promise<Armory> {
  const db = await startTestDb();
  const seed = await seedE2e(db.url);
  const app = await startApp({ databaseUrl: db.url });
  const browser = await launchBrowser();
  return { db, app, browser, seed };
}

export async function stopArmory(a: Partial<Armory>) {
  await a.browser?.close();
  await a.app?.stop();
  await a.db?.stop();
}

/** Opens `path`, waits for `testid` (and hydration), runs axe at 1280x800. `saved` fills ac.savedBuilds first. */
export async function auditPage(
  a: Armory,
  path: string,
  testid: string,
  saved?: { slug: string; name: string }[],
): Promise<{ violations: AxeViolation[]; page: P }> {
  const context = await a.browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = (await context.newPage()) as P;
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(10000);
  try {
    if (saved) {
      await page.addInitScript((v: string) => localStorage.setItem('ac.savedBuilds', v), JSON.stringify(saved));
    }
    await page.goto(a.app.baseUrl + path);
    await page.getByTestId(testid).first().waitFor();
    await page.waitForSelector('body[data-hydrated="true"]');
    const count = await page.getByTestId(testid).count();
    if (count < 1) throw new Error(`${testid} missing on ${path}`);
    return { violations: await runAxe(page), page };
  } finally {
    await context.close();
  }
}

export const audit = async (a: Armory, path: string, testid: string, saved?: { slug: string; name: string }[]) =>
  (await auditPage(a, path, testid, saved)).violations;

/** The two seeded builds as the browser would have stored them. */
export const seededSaved = (seed: SeedResult) => seed.buildSlugs.map((slug, i) => ({ slug, name: `Build ${i + 1}` }));

export const buildPages = (seed: SeedResult) => PAGES(seed).filter((p) => p.path.startsWith('/builds'));
