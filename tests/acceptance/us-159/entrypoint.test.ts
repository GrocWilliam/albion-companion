// #159 criteria on docker/entrypoint.sh started directly (CI has no Docker): START_POSTGRES=0, the test db, a free
// port. Backups are checked through the entrypoint's output, /health and the files in BACKUP_DIR.
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dumpsIn, todayUtc } from '../support/backup.ts';
import {
  cyclicDistance,
  fakeSleepPath,
  freePort,
  nextBackupSeconds,
  secondsUntilNextBackup,
  startEntrypoint,
  waitForHealth,
  waitForOutput,
  type RunningEntrypoint,
} from '../support/deploy.ts';

const url = process.env.DATABASE_URL ?? '';
const tmps: string[] = [];
let running: RunningEntrypoint | undefined;

const tmp = () => {
  const d = mkdtempSync(join(tmpdir(), 'acceptance-us159-'));
  tmps.push(d);
  return d;
};

beforeAll(() => {
  if (!url) throw new Error('DATABASE_URL is not set: run.sh could not start the test database');
});
afterEach(async () => {
  await running?.stop();
  running = undefined;
}, 60_000);
afterAll(async () => {
  await running?.stop();
  for (const d of tmps) rmSync(d, { recursive: true, force: true });
}, 60_000);

describe('given startEntrypoint(url, port) with no extra env', () => {
  test('the output has no "backups scheduled" and /health answers 200', async () => {
    running = startEntrypoint(url, await freePort());
    const health = await waitForHealth(running, 60_000);
    expect(health?.status).toBe(200);
    expect(running.output()).not.toContain('backups scheduled');
    expect(running.output()).not.toContain('next backup in');
  }, 90_000);
});

describe('given BACKUP_ENABLED=1 and a temp BACKUP_DIR', () => {
  test('/health answers 200, the output announces the schedule and the seconds to the next 04:00 UTC', async () => {
    const dir = tmp();
    running = startEntrypoint(url, await freePort(), { BACKUP_ENABLED: '1', BACKUP_DIR: dir });
    const health = await waitForHealth(running, 60_000);
    expect(health?.status).toBe(200);
    expect(await waitForOutput(running, /next backup in \d+ s/, 15_000)).toBe(true);
    const expected = secondsUntilNextBackup();
    const out = running.output();
    expect(out).toContain(`backups scheduled daily at 04:00 UTC in ${dir}`);
    expect(cyclicDistance(nextBackupSeconds(out)!, expected)).toBeLessThanOrEqual(5);
  }, 90_000);
});

describe('given BACKUP_ENABLED=1 and a fake sleep that returns at once on its first call', () => {
  test('within 30 s BACKUP_DIR holds albion-<today>.dump, the output says "backup written" and /health answers 200', async () => {
    const dir = tmp();
    const day = todayUtc();
    running = startEntrypoint(url, await freePort(), {
      BACKUP_ENABLED: '1',
      BACKUP_DIR: dir,
      PATH: fakeSleepPath().path,
    });
    const health = await waitForHealth(running, 60_000);
    expect(health?.status).toBe(200);
    expect(await waitForOutput(running, /backup written/, 30_000)).toBe(true);
    expect(dumpsIn(dir)).toContain(`albion-${day}.dump`);
    expect((await waitForHealth(running, 10_000))?.status).toBe(200);
  }, 120_000);

  test('with a BACKUP_DIR that cannot be created, within 30 s the output says "backup failed (" and /health still answers 200', async () => {
    const parent = tmp();
    const file = join(parent, 'regular-file');
    writeFileSync(file, 'x');
    const dir = join(file, 'backups');
    running = startEntrypoint(url, await freePort(), {
      BACKUP_ENABLED: '1',
      BACKUP_DIR: dir,
      PATH: fakeSleepPath().path,
    });
    const health = await waitForHealth(running, 60_000);
    expect(health?.status).toBe(200);
    expect(await waitForOutput(running, /backup failed \(/, 30_000)).toBe(true);
    expect(existsSync(dir)).toBe(false);
    expect((await waitForHealth(running, 10_000))?.status).toBe(200);
  }, 120_000);
});
