import { afterAll, beforeAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { hasItems, runImport } from './index';
import { createDb, type Db } from '../src/lib/server/db';
import { startTestDb, type TestDb } from '../scripts/test-db';

const ROOT = join(import.meta.dir, '..');
const DUMPS = join(ROOT, 'tests/fixtures/dumps');

test('runImport rejects a missing dumps dir before touching the db', async () => {
  const db = createDb('postgres://nobody:nobody@127.0.0.1:1/none');
  await expect(runImport({ dumpsDir: '/nonexistent', db })).rejects.toThrow(/cannot read/);
});

let testDb: TestDb;
let db: Db;

beforeAll(async () => {
  testDb = await startTestDb();
  db = createDb(testDb.url);
}, 60_000);
afterAll(async () => {
  if (db) await db.$client.end({ timeout: 5 });
  await testDb?.stop();
});

test('hasItems is false on an empty db and true once imported', async () => {
  expect(await hasItems(db)).toBe(false);
  await runImport({ dumpsDir: DUMPS, db });
  expect(await hasItems(db)).toBe(true);
}, 60_000);

const runCli = (args: string[]) =>
  Bun.spawnSync(['bun', 'importer/index.ts', ...args], {
    cwd: ROOT,
    env: { ...process.env, DATABASE_URL: testDb.url, DUMPS_DIR: DUMPS },
  });
const importRuns = async () =>
  (await db.$client`select count(*)::int as n from data_runs where kind = 'import'`)[0].n as number;

test('the CLI with --if-empty skips the import when items has rows; without it, it imports again', async () => {
  const before = await importRuns();
  const skipped = runCli(['--if-empty']);
  expect(skipped.exitCode).toBe(0);
  expect(skipped.stdout.toString()).toContain('import skipped');
  expect(await importRuns()).toBe(before);

  const again = runCli([]);
  expect(again.exitCode).toBe(0);
  expect(await importRuns()).toBe(before + 1);
}, 60_000);

test('parseConstants gives one-line errors and requires rrr_city_bonus', async () => {
  const { parseConstants } = await import('./index');
  const ok = { key: 'rrr_city_bonus', value: 0.367, effective_from: '2026-01-01', source: 'default' };
  expect(parseConstants([ok], { Martlock: ['mace'] }).map((r) => r.key)).toEqual([
    'rrr_city_bonus',
    'city_bonus:Martlock:mace',
  ]);
  expect(() => parseConstants([{ ...ok, effective_from: 'nope' }], {})).toThrow(
    /game-constants\.json is invalid: 0\.effective_from/,
  );
  expect(() => parseConstants([ok], { Martlock: [''] })).toThrow(/city-bonuses\.json is invalid/);
  expect(() => parseConstants([], {})).toThrow(/no rrr_city_bonus/);
});
