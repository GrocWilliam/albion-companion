// The shared e2e layer of tests/support/ (fake AODP, seedE2e, PAGES) seen from the acceptance tests: running the seed,
// reading what it wrote, the pages list, and scans of the e2e files' imports. Actions and reads only: the expected
// values stay in the frozen tests.
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { spawnSync } from 'node:child_process';
import { startTestDb, type TestDb } from '../../../scripts/test-db.ts';
import type { Sql } from './db.ts';
import { cleanCheckout, ROOT } from './repo.ts';
import { fetchPage } from './craft-page.ts';
import { hasTestId, textOf, visibleText, type Page } from './layout.ts';
import { goldEmptyTexts } from './gold.ts';

export { startTestDb, type TestDb };

export type SeedResult = {
  itemId: string;
  craftItemId: string;
  intermediateId: string;
  buildSlugs: [string, string];
  category: string;
};

export type SeedRun = {
  /** Exit code of the process that ran seedE2e. */
  code: number | null;
  /** The resolved SeedResult (null when seedE2e rejected or never printed one). */
  result: SeedResult | null;
  /** The message of the error seedE2e rejected with ('' when it resolved). */
  error: string;
  output: string;
  /** The TMPDIR the seed ran with (a fresh, private directory). */
  tmpDir: string;
};

const RUNNER = `
const [modulePath, url] = process.argv.slice(-2);
try {
  const { seedE2e } = await import(modulePath);
  const result = await seedE2e(url);
  console.log('SEED_RESULT=' + JSON.stringify(result));
  process.exit(0);
} catch (e) {
  console.log('SEED_ERROR=' + JSON.stringify(String(e && e.message ? e.message : e)));
  process.exit(2);
}`;

/**
 * Calls seedE2e(url) of `<checkoutDir>/tests/support/seed.ts` in a bun process started in `checkoutDir` (default
 * the repository) with TMPDIR set to a new private directory, so the seed's temp copy lands there.
 */
export async function runSeed(url: string, checkoutDir = ROOT): Promise<SeedRun> {
  const tmpDir = mkdtempSync(join(tmpdir(), 'acceptance-seed-tmp-'));
  const proc = Bun.spawn(['bun', '-e', RUNNER, join(checkoutDir, 'tests', 'support', 'seed.ts'), url], {
    cwd: checkoutDir,
    env: { ...process.env, TMPDIR: tmpDir },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const timer = setTimeout(() => proc.kill('SIGKILL'), 240_000);
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);
  const ok = /^SEED_RESULT=(.*)$/m.exec(stdout);
  const err = /^SEED_ERROR=(.*)$/m.exec(stdout);
  const output = stdout + stderr;
  if (!ok) console.log(`--- seedE2e did not resolve (exit ${code}); output:\n${output.slice(-4000)}`);
  return {
    code,
    result: ok ? (JSON.parse(ok[1]) as SeedResult) : null,
    error: err ? (JSON.parse(err[1]) as string) : '',
    output,
    tmpDir,
  };
}

/** Entries left in the seed's private TMPDIR (names only). */
export const leftInSeedTmp = (run: SeedRun): string[] => readdirSync(run.tmpDir);

export const removeSeedTmp = (run: SeedRun) => rmSync(run.tmpDir, { recursive: true, force: true });

/** A clean copy of the working tree without build/ (so no build/collector), its node_modules linked to the repo's. */
export function checkoutWithoutCollector() {
  const checkout = cleanCheckout();
  symlinkSync(join(ROOT, 'node_modules'), join(checkout.dir, 'node_modules'));
  return checkout;
}

/** `git status --porcelain <path>` of the repository. */
export function gitStatus(path: string): string {
  const r = spawnSync('git', ['status', '--porcelain', path], { cwd: ROOT, encoding: 'utf8' });
  return r.stdout + r.stderr;
}

// ---- the fake AODP modules ----

/** Both modules: the acceptance re-export and the shared one (import errors propagate). */
export async function fakeAodpModules(): Promise<{ acceptance: any; shared: any }> {
  const acceptance = await import(join(ROOT, 'tests/acceptance/support/aodp.ts'));
  const shared = await import(join(ROOT, 'tests/support/fake-aodp.ts'));
  return { acceptance, shared };
}

// ---- imports of the e2e files ----

function filesUnder(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? filesUnder(p) : [p];
  });
}

/** Every file under a repository folder (repo-relative paths). */
export const repoFilesUnder = (folder: string): string[] =>
  filesUnder(join(ROOT, folder)).map((p) => relative(ROOT, p));

/** The module specifiers a source file imports or re-exports (static, dynamic and require). */
export function importedPaths(repoPath: string): string[] {
  const text = readFileSync(join(ROOT, repoPath), 'utf8');
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\b[^'"`;]*?\bfrom\s*['"`]([^'"`]+)['"`]/g,
    /\bimport\s*['"`]([^'"`]+)['"`]/g,
    /\bimport\s*\(\s*['"`]([^'"`]+)['"`]/g,
    /\brequire\s*\(\s*['"`]([^'"`]+)['"`]/g,
  ];
  for (const re of patterns) for (const m of text.matchAll(re)) out.push(m[1]);
  return out;
}

// ---- reads of the seeded database ----

export type SnapshotRow = {
  location: string;
  sellPriceMin: number | null;
  dates: { sellPriceMin: Date | null; sellPriceMax: Date | null; buyPriceMin: Date | null; buyPriceMax: Date | null };
};

/** price_snapshots rows of one item, server and quality. */
export async function snapshots(sql: Sql, itemId: string, server: string, quality: number): Promise<SnapshotRow[]> {
  const rows = await sql`
    select location_id, sell_price_min, sell_price_min_date, sell_price_max_date, buy_price_min_date, buy_price_max_date
    from price_snapshots where item_id = ${itemId} and server = ${server} and quality = ${quality}`;
  return rows.map((r) => ({
    location: r.location_id,
    sellPriceMin: r.sell_price_min === null ? null : Number(r.sell_price_min),
    dates: {
      sellPriceMin: r.sell_price_min_date,
      sellPriceMax: r.sell_price_max_date,
      buyPriceMin: r.buy_price_min_date,
      buyPriceMax: r.buy_price_max_date,
    },
  }));
}

/** The 7 crafting cities (locations.is_crafting_city). */
export async function craftingCities(sql: Sql): Promise<string[]> {
  const rows = await sql`select location_id from locations where is_crafting_city order by location_id`;
  return rows.map((r) => r.location_id as string);
}

/** Ids of the resources of an item's variant-0 recipe. */
export async function recipeResourceIds(sql: Sql, itemId: string): Promise<string[]> {
  const rows = await sql`select resources from recipes where item_id = ${itemId} and variant = 0`;
  return rows.length ? (rows[0].resources as { item_id: string }[]).map((r) => r.item_id) : [];
}

/** items.category of an item (undefined when the item is unknown). */
export async function itemCategory(sql: Sql, itemId: string): Promise<string | null | undefined> {
  const rows = await sql`select category from items where item_id = ${itemId}`;
  return rows.length ? (rows[0].category as string | null) : undefined;
}

/** price_history scales present for an item, and its newest ts. */
export async function historyOf(sql: Sql, itemId: string): Promise<{ scales: number[]; newest: Date | null }> {
  const rows = await sql`select distinct scale from price_history where item_id = ${itemId} order by scale`;
  const [n] = await sql`select max(ts) as newest from price_history where item_id = ${itemId}`;
  return { scales: rows.map((r) => Number(r.scale)), newest: n.newest };
}

/** The newest gold_prices.ts (null when empty). */
export async function newestGold(sql: Sql): Promise<Date | null> {
  const [r] = await sql`select max(ts) as newest from gold_prices`;
  return r.newest;
}

/** Number of data_runs rows of each kind. */
export async function dataRunKinds(sql: Sql): Promise<Record<string, number>> {
  const rows = await sql`select kind, count(*)::int as n from data_runs group by kind`;
  return Object.fromEntries(rows.map((r) => [r.kind, r.n]));
}

export type SavedBuild = { slug: string; name: string; server: string; slots: Record<string, { itemId: string; quality: number }> };

/** Every row of builds. */
export async function savedBuilds(sql: Sql): Promise<SavedBuild[]> {
  const rows = await sql`select slug, name, server, slots from builds order by name`;
  return rows.map((r) => ({ slug: r.slug, name: r.name, server: r.server, slots: r.slots }));
}

// ---- the pages list ----

export type PageEntry = { name: string; path: string; testid: string };

/** PAGES(seed) of tests/support/pages.ts. */
export async function pagesFor(seed: SeedResult): Promise<PageEntry[]> {
  const mod = await import(join(ROOT, 'tests/support/pages.ts'));
  if (typeof mod.PAGES !== 'function') throw new Error('tests/support/pages.ts does not export PAGES()');
  return mod.PAGES(seed);
}

/** GET <base>/<lang><path>: status and HTML. */
export const openUnder = (base: string, lang: 'en' | 'fr', path: string): Promise<Page> =>
  fetchPage(base, `/${lang}${path === '/' ? '' : path}`);

/** Whether the gold page's HTML shows its empty state (one of the catalog's gold empty texts). */
export const showsGoldEmptyState = (page: Page, lang: 'en' | 'fr'): boolean =>
  goldEmptyTexts(lang).some((t) => visibleText(page).includes(t));

export { fetchPage, hasTestId, textOf, type Page };

// ---- the app on the seeded database ----

/** Starts the built app on `databaseUrl` with startApp of tests/support/app.ts. */
export async function startSeededApp(databaseUrl: string): Promise<{ baseUrl: string; stop: () => Promise<void> }> {
  const mod = await import(join(ROOT, 'tests/support/app.ts'));
  return mod.startApp({ databaseUrl });
}

/** The head-slot item of the imported dump fixture with the smallest item id (code-point order). */
export async function smallestHeadItemId(sql: Sql): Promise<string> {
  const [row] = await sql`select item_id from items where stats->>'slot' = 'head' order by item_id collate "C" limit 1`;
  return row.item_id as string;
}
