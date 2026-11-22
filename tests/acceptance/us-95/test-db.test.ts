// #95: startTestDb's stop() is checked by state, not by wall-clock time: once it resolves the postmaster process is
// gone and connections fail. The 30 s bound only catches a hang.
import { expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { alive, startTestDb } from '../../../scripts/test-db';
import { ROOT } from '../support/repo.ts';

async function postmasterPid(url: string): Promise<number> {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [row] = await sql<{ pid: string }[]>`select split_part(pg_read_file('postmaster.pid'), E'\n', 1) as pid`;
    return Number(row.pid);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function connectionFails(url: string): Promise<boolean> {
  const after = postgres(url, { max: 1, connect_timeout: 2, onnotice: () => {} });
  try {
    await after`select 1`;
    return false;
  } catch {
    return true;
  } finally {
    await after.end({ timeout: 1 });
  }
}

test('stop returns once the postmaster is gone: its pid no longer exists and a connection fails', async () => {
  const { url, stop } = await startTestDb();
  const pid = await postmasterPid(url);
  expect(pid).toBeGreaterThan(1);
  expect(alive(pid)).toBe(true);
  const started = Date.now();
  await stop();
  expect(Date.now() - started).toBeLessThan(30_000);
  expect(alive(pid)).toBe(false);
  expect(await connectionFails(url)).toBe(true);
}, 90_000);

test('stop kills the postmaster itself: it does not depend on pg_ctl stopping it', async () => {
  const { url, stop } = await startTestDb();
  const pid = await postmasterPid(url);
  // From now on `pg_ctl` is a no-op that succeeds: a stop() that only waits on pg_ctl leaves the postmaster running.
  const bin = mkdtempSync(join(tmpdir(), 'fake-pgctl-'));
  chmodSync(bin, 0o755);
  writeFileSync(join(bin, 'pg_ctl'), '#!/bin/sh\nexit 0\n');
  chmodSync(join(bin, 'pg_ctl'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path}`;
  try {
    await stop();
  } finally {
    process.env.PATH = path;
  }
  expect(alive(pid)).toBe(false);
  expect(await connectionFails(url)).toBe(true);
}, 90_000);

test('the old timing test is gone from scripts/', () => {
  expect(readFileSync(join(ROOT, 'scripts', 'test-db.test.ts'), 'utf8')).not.toContain('stop returns promptly');
});
