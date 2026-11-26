// Reads of docs/acceptance.md and docs/prd.md's success criteria, the pure checkAcceptanceDoc of
// scripts/acceptance-doc.test.ts (run in a bun test subprocess: importing a test file registers its tests), and the
// browser reads of the two criteria tests. Actions and reads only: the expected values stay in the frozen tests.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, readRepoFile } from './repo.ts';

export type Row = { criterion: string; file: string; name: string };

/** Bullets of the `## Success criteria` section of docs/prd.md, without their `- `. */
export function successCriteria(prd = readRepoFile('docs/prd.md')): string[] {
  const lines = prd.split('\n');
  const start = lines.findIndex((l) => l.trim() === '## Success criteria');
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());
}

const stripTicks = (s: string) => s.trim().replace(/^`([\s\S]*)`$/, '$1');

/** Table rows of an acceptance document (header and separator skipped). Cells are trimmed, a whole-cell backtick pair removed. */
export function acceptanceRows(text = readRepoFile('docs/acceptance.md')): Row[] {
  const rows: Row[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim());
    if (cells.length < 3) continue;
    if (/^-+:?$|^:-+:?$/.test(cells[0].replace(/\s/g, '')) || cells[0] === 'Criterion') continue;
    rows.push({ criterion: cells[0], file: stripTicks(cells[1]), name: stripTicks(cells[2]) });
  }
  return rows;
}

export const rowFor = (rows: Row[], startsWith: string): Row | undefined =>
  rows.find((r) => r.criterion.startsWith(startsWith));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whether `name` is a bun test title, a Go func name or a run.sh `check` label of the file's text. */
export function nameInFile(file: string, name: string): boolean {
  const src = readFileSync(join(ROOT, file), 'utf8');
  const n = esc(name);
  if (file.endsWith('.go')) return new RegExp(`func\\s+${n}\\s*\\(`).test(src);
  if (file.endsWith('.sh')) return new RegExp(`check\\s+(["'])${n}\\1`).test(src);
  return new RegExp(`\\b(?:test|it)(?:\\.\\w+)?\\(\\s*(["'\`])${n}\\1`).test(src);
}

export const fileExists = (file: string) => file !== '' && existsSync(join(ROOT, file));

/** Runs `bun test <file> -t <exact name>`: exit code and output. */
export async function runCoveringTest(file: string, name: string) {
  const proc = Bun.spawn(['bun', 'test', '--timeout', '120000', file, '-t', `^${esc(name)}$`], {
    cwd: ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, FORGE_PREBUILT: '1' },
  });
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  const output = out + err;
  if (code !== 0) console.log(output.slice(-4000));
  return { code, output, ran: /\b[1-9]\d* pass/.test(output) };
}

/**
 * checkAcceptanceDoc(prdText, acceptanceText, readFile) of scripts/acceptance-doc.test.ts, JSON-serialised
 * (`null` when the function returned nothing) so any report shape can be searched. readFile reads repo-relative paths.
 */
export async function checkDoc(prdText: string, acceptanceText: string): Promise<{ json: string; error: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-doc-'));
  try {
    const wrapper = join(dir, 'wrap.test.ts');
    writeFileSync(
      wrapper,
      `import { test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
test('wrapper', async () => {
  const mod: any = await import(${JSON.stringify(join(ROOT, 'scripts/acceptance-doc.test.ts'))});
  const input = JSON.parse(readFileSync(${JSON.stringify(join(dir, 'in.json'))}, 'utf8'));
  const readFile = (p: string) => readFileSync(join(${JSON.stringify(ROOT)}, p), 'utf8');
  const r = await mod.checkAcceptanceDoc(input.prd, input.acceptance, readFile);
  console.log('CHECK_RESULT=' + JSON.stringify(JSON.stringify(r === undefined ? null : r)));
});
`,
    );
    writeFileSync(join(dir, 'in.json'), JSON.stringify({ prd: prdText, acceptance: acceptanceText }));
    const proc = Bun.spawn(['bun', 'test', wrapper, '-t', '^wrapper$'], {
      cwd: ROOT,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    const m = /^CHECK_RESULT=(.*)$/m.exec(out + err);
    return m ? { json: JSON.parse(JSON.parse(m[1])) === null ? 'null' : JSON.parse(m[1]), error: '' } : { json: '', error: (out + err).slice(-2000) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Whether the reported problems are empty: `null`, `[]`, `{}`, `""`, or a list/object with only empty values. */
export function reportsNothing(json: string): boolean {
  const v = JSON.parse(json);
  const empty = (x: unknown): boolean =>
    x === null || x === undefined || x === '' || x === true ||
    (Array.isArray(x) && x.every(empty)) ||
    (typeof x === 'object' && !Array.isArray(x) && Object.values(x as object).every(empty));
  return empty(v);
}

// ---- browser reads ----

export function launch() {
  const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR + '/')('playwright-core');
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] }) as Promise<any>;
}

async function newPage(browser: any, base: string) {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.setDefaultNavigationTimeout(10000);
  // Item icons point at render.albiononline.com: tests never reach the network.
  await page.route((u: URL) => u.hostname !== new URL(base).hostname, (r: any) => r.abort());
  return { context, page };
}

const hydrated = (page: any) => page.waitForSelector('body[data-hydrated="true"]', { state: 'attached', timeout: 10_000 });
const norm = (s: string) => s.replace(/[\s  ]+/g, ' ').trim();

export type PriceSheet = { status: number; rows: { text: string; age: string; staleMarks: number }[]; errorPanels: number };

/** Opens a market item sheet and reads each price row that shows a price age. */
export async function readPriceSheet(browser: any, base: string, path: string, staleLabel: string): Promise<PriceSheet> {
  const { context, page } = await newPage(browser, base);
  try {
    const res = await page.goto(base + path);
    await hydrated(page);
    await page.getByTestId('market-price-table').waitFor();
    const rows: PriceSheet['rows'] = [];
    const all = page.getByTestId('market-price-table').getByTestId('market-price-row');
    for (let i = 0; i < (await all.count()); i++) {
      const row = all.nth(i);
      const ages = row.getByTestId('market-price-age');
      if ((await ages.count()) === 0) continue;
      rows.push({
        text: norm(await row.innerText()),
        age: norm(await ages.first().innerText()),
        staleMarks: await row.locator(`[aria-label="${staleLabel}"]`).count(),
      });
    }
    const errorPanels = await page.locator('[role="alert"], [data-testid*="error"]').count();
    return { status: res.status(), rows, errorPanels };
  } finally {
    await context.close();
  }
}

/** Visible text nodes (trimmed, whitespace normalised) of header, main and footer. */
const TEXT_NODES = () => {
  const out: string[] = [];
  for (const sel of ['header', 'main', 'footer']) {
    for (const root of Array.from(document.querySelectorAll(sel))) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement;
        if (!el || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const t = (n.textContent ?? '').replace(/[\s  ]+/g, ' ').trim();
        if (t) out.push(t);
      }
    }
  }
  return out;
};

export type SwitchResult = { before: string; after: string; texts: string[]; status: number };

/** Opens `/en<path>`, clicks the language switch and reads the resulting URL (path+query) and visible text nodes. */
export async function switchToFrench(browser: any, base: string, path: string, testid: string): Promise<SwitchResult> {
  const { context, page } = await newPage(browser, base);
  try {
    await page.goto(`${base}/en${path === '/' ? '' : path}`);
    await hydrated(page);
    await page.getByTestId(testid).first().waitFor();
    const u = new URL(page.url());
    const before = u.pathname + u.search;
    await page.getByTestId('header-lang-switch').click();
    await page.waitForURL((x: URL) => x.pathname === '/fr' || x.pathname.startsWith('/fr/'));
    await hydrated(page);
    await page.getByTestId(testid).first().waitFor();
    const v = new URL(page.url());
    return { before, after: v.pathname + v.search, texts: await page.evaluate(TEXT_NODES), status: 200 };
  } finally {
    await context.close();
  }
}

/** Catalog values (whitespace normalised) of messages/en.json that differ from their French value. */
export function englishOnlyValues(): Set<string> {
  const read = (l: string) => JSON.parse(readRepoFile(`messages/${l}.json`)) as Record<string, unknown>;
  const en = read('en');
  const fr = read('fr');
  const out = new Set<string>();
  for (const [k, v] of Object.entries(en)) {
    if (typeof v !== 'string' || k.startsWith('$')) continue;
    if (v !== fr[k]) out.add(norm(v));
  }
  // A text that is also some key's French value is French (e.g. "Tier").
  for (const v of Object.values(fr)) if (typeof v === 'string') out.delete(norm(v));
  return out;
}
