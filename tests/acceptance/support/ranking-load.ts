// The ranking load test: seedRanking() of scripts/seed-ranking.ts, `bun scripts/load-ranking.ts` and the Makefile's
// load step. Actions and reads only: the expected values stay in the frozen tests.
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './repo.ts';
import type { Sql } from './db.ts';

export const LOAD_CATEGORY = 'ranking_load';
export const CRAFTING_CITIES = ['Bridgewatch', 'Caerleon', 'Fort Sterling', 'Lymhurst', 'Martlock', 'Thetford', 'Brecilien'];

/** seedRanking(url, {count, category}) of scripts/seed-ranking.ts. */
export async function seedRanking(url: string, count = 2000, category = LOAD_CATEGORY): Promise<void> {
  const mod: Record<string, any> = await import(`${ROOT}/scripts/seed-ranking.ts`);
  if (typeof mod.seedRanking !== 'function') throw new Error('scripts/seed-ranking.ts does not export seedRanking()');
  await mod.seedRanking(url, { count, category });
}

export const seededItemCount = async (sql: Sql, category = LOAD_CATEGORY) =>
  Number((await sql`select count(*)::int as n from items where category = ${category} and subcategory = ${category}`)[0].n);

/** Seeded items without a variant-0 recipe of 2 or 3 resources that all exist in items. */
export const itemsWithBadRecipe = async (sql: Sql, category = LOAD_CATEGORY) =>
  Number(
    (
      await sql`select count(*)::int as n from items i where i.category = ${category} and not exists (
        select 1 from recipes r where r.item_id = i.item_id and r.variant = 0
          and jsonb_array_length(r.resources) between 2 and 3
          and not exists (select 1 from jsonb_array_elements(r.resources) e
                          where not exists (select 1 from items x where x.item_id = e->>'item_id')))`
    )[0].n,
  );

/** Seeded items lacking a row of `table` for some crafting city (quality 1; scale 24 for the history). */
export async function itemsMissingCities(sql: Sql, table: 'price_snapshots' | 'price_history', category = LOAD_CATEGORY) {
  const extra = table === 'price_history' ? sql`and t.scale = 24` : sql``;
  const rows = await sql`select count(*)::int as n from items i where i.category = ${category} and (
    select count(distinct t.location_id) from ${sql(table)} t
    where t.item_id = i.item_id and t.quality = 1 and t.location_id in ${sql(CRAFTING_CITIES)} ${extra}) < 7`;
  return Number(rows[0].n);
}

export type LoadRun = { code: number; stdout: string; stderr: string; leftovers: string[] };

/** Processes whose command line or environment carries `marker`. */
function processesWith(marker: string): string[] {
  const found: string[] = [];
  for (const pid of readdirSync('/proc').filter((p) => /^\d+$/.test(p))) {
    if (Number(pid) === process.pid) continue;
    for (const file of ['cmdline', 'environ']) {
      try {
        if (readFileSync(`/proc/${pid}/${file}`, 'latin1').includes(marker)) {
          found.push(`${pid}: ${readFileSync(`/proc/${pid}/cmdline`, 'latin1').replaceAll('\0', ' ').slice(0, 120)}`);
          break;
        }
      } catch {
        /* gone or not readable */
      }
    }
  }
  return found;
}

/** `bun scripts/load-ranking.ts` with extra env; `leftovers` lists processes still carrying its private TMPDIR. */
export async function runLoadRanking(env: Record<string, string> = {}): Promise<LoadRun> {
  const tmp = mkdtempSync(join(tmpdir(), 'acceptance-load-'));
  chmodSync(tmp, 0o755);
  try {
    const proc = Bun.spawn(['bun', 'scripts/load-ranking.ts'], {
      cwd: ROOT,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, TMPDIR: tmp, ...env },
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    await Bun.sleep(500); // let detached children finish dying
    return { code, stdout, stderr, leftovers: processesWith(tmp) };
  } finally {
    spawnSync('rm', ['-rf', tmp]);
  }
}

/** The `<label>: <n> ms` figure printed on stdout, or null. */
export function printedMs(stdout: string, label: 'p50' | 'p95'): number | null {
  const m = new RegExp(`^${label}: (\\d+(?:\\.\\d+)?) ms\\s*$`, 'm').exec(stdout);
  return m ? Number(m[1]) : null;
}

/** `make -n <target>` output lines. */
export function dryRun(target: string): string[] {
  const r = spawnSync('make', ['-n', target], { cwd: ROOT, encoding: 'utf8' });
  return r.stdout.split('\n');
}

export const indexOfLine = (lines: string[], re: RegExp, from = 0) => {
  for (let i = from; i < lines.length; i++) if (re.test(lines[i])) return i;
  return -1;
};
