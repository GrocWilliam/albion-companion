import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { serveTestDb, type ServedDb } from '../support/db.ts';
import {
  closedPortUrl, dumpsIn, exists, fileHead, fileText, filesIn, linesOf, newDatabase, pathWithoutPostgres, pgBinDir,
  prepareSource, removeDir, rowCountsPerTable, runBackup, runRestore, seedDumps, tempDir, tmpFilesIn, todayUtc,
} from '../support/backup.ts';

let served: ServedDb;
let urlA: string;
const dirs: string[] = [];
const newDir = () => {
  const d = tempDir();
  dirs.push(d);
  return d;
};

beforeAll(async () => {
  served = await serveTestDb();
  urlA = served.url;
  expect(urlA).not.toBe('');
  await prepareSource(urlA);
}, 120_000);

afterAll(async () => {
  for (const d of dirs) removeDir(d);
  await served?.terminate(30_000);
  served?.kill();
}, 60_000);

describe('backup.sh', () => {
  test('a backup writes today\'s dump, starting with PGDMP, and leaves no temp file', async () => {
    const dir = newDir();
    const before = todayUtc();
    const r = await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir });
    expect(r.code).toBe(0);
    const after = todayUtc();
    const dumps = dumpsIn(dir);
    expect(dumps.length).toBe(1);
    expect([`albion-${before}.dump`, `albion-${after}.dump`]).toContain(dumps[0]);
    expect(filesIn(dir)).toEqual(dumps);
    expect(fileHead(join(dir, dumps[0]), 5)).toBe('PGDMP');
    expect(r.stdout.trim()).toBe(join(dir, dumps[0]));
  });

  test('a second backup the same day replaces that day\'s file', async () => {
    const dir = newDir();
    expect((await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir })).code).toBe(0);
    expect((await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir })).code).toBe(0);
    expect(dumpsIn(dir).length).toBe(1);
    expect(tmpFilesIn(dir)).toEqual([]);
  });

  test('only the 7 newest dumps are kept and other files are left alone', async () => {
    const dir = newDir();
    seedDumps(dir, Array.from({ length: 8 }, (_, i) => `albion-2026-01-0${i + 1}.dump`));
    seedDumps(dir, ['notes.txt']);
    const r = await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir });
    expect(r.code).toBe(0);
    const dumps = dumpsIn(dir);
    expect(dumps.length).toBe(7);
    expect(dumps.slice(0, 6)).toEqual([3, 4, 5, 6, 7, 8].map((d) => `albion-2026-01-0${d}.dump`));
    expect(dumps[6]).toMatch(/^albion-\d{4}-\d{2}-\d{2}\.dump$/);
    expect(dumps[6]).toBe(`albion-${todayUtc()}.dump`);
    expect(exists(join(dir, 'notes.txt'))).toBe(true);
  });

  test('a BACKUP_DIR that does not exist yet is created', async () => {
    const dir = join(newDir(), 'nested', 'backups');
    const r = await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir });
    expect(r.code).toBe(0);
    expect(dumpsIn(dir).length).toBe(1);
  });

  test('a closed database port fails with one backup.sh: line and touches nothing', async () => {
    const dir = newDir();
    seedDumps(dir, ['albion-2026-01-01.dump']);
    const r = await runBackup({ DATABASE_URL: await closedPortUrl(), BACKUP_DIR: dir });
    expect(r.code).not.toBe(0);
    const lines = linesOf(r.stderr);
    expect(lines.length).toBe(1);
    expect(lines[0].startsWith('backup.sh:')).toBe(true);
    expect(filesIn(dir)).toEqual(['albion-2026-01-01.dump']);
    expect(fileText(join(dir, 'albion-2026-01-01.dump'))).toBe('old albion-2026-01-01.dump');
  });

  test('without pg_dump on PATH, PG_BIN is used', async () => {
    const dir = newDir();
    const bin = pathWithoutPostgres();
    dirs.push(bin.dir);
    const r = await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir, PATH: bin.dir, PG_BIN: pgBinDir() }, bin.bash);
    expect(r.stderr).toBe('');
    expect(r.code).toBe(0);
    expect(dumpsIn(dir).length).toBe(1);
  });
});

describe('restore.sh', () => {
  test('no argument prints the usage and exits 2', async () => {
    const r = await runRestore(urlA);
    expect(r.code).toBe(2);
    expect(r.stderr.startsWith('usage: scripts/restore.sh <file>')).toBe(true);
  });

  test('a file that does not exist prints the usage and exits 2', async () => {
    const r = await runRestore(urlA, '/nonexistent.dump');
    expect(r.code).toBe(2);
    expect(r.stderr.startsWith('usage: scripts/restore.sh <file>')).toBe(true);
  });

  test('restoring into a migrated database with an extra build gives the same row counts as the source', async () => {
    const dir = newDir();
    expect((await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir })).code).toBe(0);
    const file = join(dir, dumpsIn(dir)[0]);
    const urlB = await newDatabase(urlA, 'restore_b', 'migrated-with-build');
    const r = await runRestore(urlB, file);
    expect(r.code).toBe(0);
    const a = await rowCountsPerTable(urlA);
    const b = await rowCountsPerTable(urlB);
    expect(a['public.builds']).toBe(2);
    expect(a['public.items']).toBeGreaterThan(0);
    expect(Object.keys(a).some((k) => k.startsWith('drizzle.'))).toBe(true);
    expect(b).toEqual(a);
  });

  test('restoring into an empty unmigrated database gives the same row counts as the source', async () => {
    const dir = newDir();
    expect((await runBackup({ DATABASE_URL: urlA, BACKUP_DIR: dir })).code).toBe(0);
    const file = join(dir, dumpsIn(dir)[0]);
    const urlC = await newDatabase(urlA, 'restore_c', 'empty');
    const r = await runRestore(urlC, file);
    expect(r.code).toBe(0);
    expect(await rowCountsPerTable(urlC)).toEqual(await rowCountsPerTable(urlA));
  });
});
