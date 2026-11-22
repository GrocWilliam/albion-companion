// Game constants and city bonuses: the importer's JSON files, the rows they load, the --if-empty CLI and the docs.
// Reads and actions only: the expected values stay in the frozen tests.
import type { Sql } from './db.ts';
import { ROOT, readRepoFile } from './repo.ts';
import { baseUrl } from './app.ts';

export type ConstantRow = { key: string; value: number; effective_from: string; source: string };

export const constantsFile = (): ConstantRow[] => JSON.parse(readRepoFile('importer/game-constants.json'));
export const cityBonusesFile = (): Record<string, string[]> => JSON.parse(readRepoFile('importer/city-bonuses.json'));

/** Pairs [city, category] of city-bonuses.json. */
export const cityBonusPairs = (): [string, string][] =>
  Object.entries(cityBonusesFile()).flatMap(([city, cats]) => cats.map((c) => [city, c] as [string, string]));

/** Rows of game_constants, with effective_from as YYYY-MM-DD and value as a number. */
export async function constantRows(sql: Sql): Promise<ConstantRow[]> {
  const rows = await sql`select key, value::float8 as value, to_char(effective_from, 'YYYY-MM-DD') as effective_from, source from game_constants order by key`;
  return rows as unknown as ConstantRow[];
}

/** Items already imported, game_constants emptied (the staging situation). */
export async function emptyGameConstants(sql: Sql): Promise<void> {
  await sql`delete from game_constants`;
}

/** `bun importer/index.ts --if-empty` on the fixture dumps. */
export async function importIfEmpty(databaseUrl: string): Promise<{ code: number; stdout: string; stderr: string }> {
  const env = { ...process.env, DATABASE_URL: databaseUrl, DUMPS_DIR: `${ROOT}/tests/fixtures/dumps` } as Record<string, string>;
  const proc = Bun.spawn(['bun', 'importer/index.ts', '--if-empty'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe', env });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

export const dataRunCount = async (sql: Sql): Promise<number> =>
  (await sql`select count(*)::int as n from data_runs`)[0].n as number;

/** The text of GET /en/about with tags removed and whitespace collapsed. */
export async function aboutText(): Promise<string> {
  const res = await fetch(`${baseUrl()}/en/about`);
  const html = await res.text();
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|\s/g, ' ').replace(/\s+/g, ' ');
}
