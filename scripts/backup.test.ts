import { afterAll, beforeAll, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { startTestDb, type TestDb } from './test-db';

let a: TestDb;
let bUrl: string;
let dir: string;

beforeAll(async () => {
  a = await startTestDb();
  const u = new URL(a.url);
  u.pathname = '/restored';
  bUrl = u.toString();
  const admin = postgres(a.url, { max: 1 });
  try {
    await admin.unsafe('create database restored');
  } finally {
    await admin.end();
  }
  dir = mkdtempSync(join(tmpdir(), 'backup-test-'));
}, 60_000);

afterAll(async () => {
  await a?.stop();
  if (dir) rmSync(dir, { recursive: true, force: true });
}, 60_000);

function sh(script: string, args: string[], url: string) {
  return spawnSync('bash', [script, ...args], {
    env: { ...process.env, DATABASE_URL: url, BACKUP_DIR: dir },
    encoding: 'utf8',
  });
}

async function counts(url: string): Promise<Record<string, number>> {
  const sql = postgres(url, { max: 1 });
  try {
    const tables = await sql<{ table_schema: string; table_name: string }[]>`
      select table_schema, table_name from information_schema.tables
      where table_schema in ('public', 'drizzle') and table_type = 'BASE TABLE' order by 1, 2`;
    const out: Record<string, number> = {};
    for (const t of tables) {
      const [row] = await sql.unsafe(`select count(*)::int as n from "${t.table_schema}"."${t.table_name}"`);
      out[`${t.table_schema}.${t.table_name}`] = row.n;
    }
    return out;
  } finally {
    await sql.end();
  }
}

test('backup then restore into another database keeps every row count', async () => {
  const sql = postgres(a.url, { max: 1 });
  await sql`insert into locations (code, name) values ('ZZ-BACKUP', 'Backup') on conflict do nothing`.catch(() => {});
  await sql.end();

  const backup = sh('scripts/backup.sh', [], a.url);
  expect(backup.status, backup.stderr).toBe(0);
  const file = backup.stdout.trim();
  expect(readdirSync(dir).filter((f) => f.endsWith('.dump'))).toHaveLength(1);

  const restore = sh('scripts/restore.sh', [file], bUrl);
  expect(restore.status, restore.stderr).toBe(0);
  expect(await counts(bUrl)).toEqual(await counts(a.url));
}, 60_000);

test('restore without a file prints usage and exits 2', () => {
  const r = sh('scripts/restore.sh', [], bUrl);
  expect(r.status).toBe(2);
  expect(r.stderr.startsWith('usage: scripts/restore.sh <file>')).toBe(true);
});

test('backup against a closed port fails with one backup.sh: line', () => {
  const r = sh('scripts/backup.sh', [], 'postgres://x@127.0.0.1:1/none');
  expect(r.status).not.toBe(0);
  expect(r.stderr.trim().split('\n')).toHaveLength(1);
  expect(r.stderr.startsWith('backup.sh:')).toBe(true);
  expect(readdirSync(dir).some((f) => f.endsWith('.tmp'))).toBe(false);
});
