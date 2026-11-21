// Shared helpers for the importer CLI (`make import`): running it, temp dumps dirs, reading the database it fills.
// Actions and reads only: the expected values stay in the frozen tests.
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FIXTURE_FORMATTED, FIXTURE_ITEMS } from './dumps.ts';
import type { Sql } from './db.ts';
import { ROOT } from './repo.ts';

export type CliResult = { code: number; stdout: string; stderr: string };

/** `make import` against `databaseUrl`; `dumpsDir` undefined means DUMPS_DIR is not set at all. */
export async function makeImport(databaseUrl: string, dumpsDir?: string): Promise<CliResult> {
  const env: Record<string, string | undefined> = { ...process.env, DATABASE_URL: databaseUrl };
  delete env.DUMPS_DIR;
  if (dumpsDir !== undefined) env.DUMPS_DIR = dumpsDir;
  const proc = Bun.spawn(['make', 'import'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe', env: env as Record<string, string> });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

/** Non-empty lines of a text. */
export const linesOf = (text: string): string[] => text.split('\n').filter((l) => l.trim() !== '');

/** The line `imported <n> items, <m> recipes, <k> unresolved` printed on stdout, parsed; null if there is none. */
export function importedSummary(stdout: string): { items: number; recipes: number; unresolved: number } | null {
  for (const line of linesOf(stdout)) {
    const m = /^imported (\d+) items, (\d+) recipes, (\d+) unresolved$/.exec(line.trim());
    if (m) return { items: Number(m[1]), recipes: Number(m[2]), unresolved: Number(m[3]) };
  }
  return null;
}

/** A new temp dumps dir holding a copy of the committed fixture (both files). Remove it with rmSync. */
export function tempDumpsDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-dumps-'));
  mkdirSync(join(dir, 'formatted'));
  cpSync(join(ROOT, FIXTURE_ITEMS), join(dir, 'items.json'));
  cpSync(join(ROOT, FIXTURE_FORMATTED), join(dir, 'formatted/items.json'));
  return dir;
}

export const writeInDumpsDir = (dir: string, file: string, text: string) => writeFileSync(join(dir, file), text);
export const removeDir = (dir: string) => rmSync(dir, { recursive: true, force: true });

const DATA_TABLES = ['recipes', 'watchlist', 'price_history', 'price_snapshots', 'builds', 'items', 'locations', 'game_constants', 'data_runs'];
export const ALL_TABLES = [...DATA_TABLES].sort();

/** Empties every data table (the migration journal is kept): the db is "migrated and empty" again. */
export async function emptyDb(sql: Sql): Promise<void> {
  await sql.unsafe(`truncate ${DATA_TABLES.join(', ')} restart identity cascade`);
}

/** Row count of each data table. */
export async function rowCounts(sql: Sql): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const t of ALL_TABLES) out[t] = (await sql.unsafe(`select count(*)::int as n from ${t}`))[0].n;
  return out;
}

const KEYS: Record<string, string> = {
  items: 'item_id',
  recipes: 'item_id, variant',
  locations: 'location_id',
  game_constants: 'key, effective_from',
};

/** Every row of a table ordered by its key, serialized (row-by-row comparison of contents). */
export async function tableContents(sql: Sql, table: 'items' | 'recipes' | 'locations' | 'game_constants'): Promise<string[]> {
  const rows = await sql.unsafe(`select * from ${table} order by ${KEYS[table]}`);
  return rows.map((r) => JSON.stringify(r));
}

export const itemRow = async (sql: Sql, id: string) =>
  (await sql`select * from items where item_id = ${id}`)[0] as Record<string, any> | undefined;
export const recipeCount = async (sql: Sql, id: string) =>
  (await sql`select count(*)::int as n from recipes where item_id = ${id}`)[0].n as number;
export const locationRows = async (sql: Sql) =>
  (await sql`select * from locations order by location_id`) as unknown as Record<string, any>[];
export const dataRuns = async (sql: Sql) => (await sql`select * from data_runs order by id`) as unknown as Record<string, any>[];
