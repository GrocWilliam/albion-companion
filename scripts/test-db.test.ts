import { describe, expect, test } from 'bun:test';
import postgres from 'postgres';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { alive, freePort, removalsDone, removeLater, run, serverAccount, startTestDb, type TestDb } from './test-db';

describe('alive', () => {
  const self = process.pid; // kill(pid, 0) succeeds for us, so only the stat reader decides

  test('a running process is alive', () => {
    expect(alive(self, () => `${self} (postgres) S 1 ${self} ${self}`)).toBe(true);
  });

  test('a zombie is not alive, even though kill(pid, 0) still answers', () => {
    expect(alive(self, () => `${self} (postgres) Z 1 ${self} ${self}`)).toBe(false);
  });

  test('a comm with spaces or parentheses still reads the state after the last parenthesis', () => {
    expect(alive(self, () => `${self} (a (b) c) Z 1`)).toBe(false);
    expect(alive(self, () => `${self} (a (b) c) S 1`)).toBe(true);
  });

  test('without /proc, kill(pid, 0) decides', () => {
    expect(
      alive(self, () => {
        throw new Error('ENOENT');
      }),
    ).toBe(true);
  });

  test('a pid that does not exist is not alive', () => {
    expect(alive(2 ** 22 + 7, () => 'unused')).toBe(false);
  });
});

test('removeLater returns at once and removes the tree in the background', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'remove-later-'));
  mkdirSync(join(dir, 'a', 'b'), { recursive: true });
  writeFileSync(join(dir, 'a', 'b', 'f'), 'x');
  removeLater(dir);
  await removalsDone();
  expect(existsSync(dir)).toBe(false);
});

test('freePort never returns 10080', async () => {
  const port = await freePort();
  expect(port).toBeGreaterThan(0);
  expect(port).not.toBe(10080);
});

test('startTestDb serves a migrated database until stop', async () => {
  const { url, stop } = await startTestDb();
  expect(url).toMatch(/^postgres:\/\/postgres@localhost:\d+\/\w+$/);
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const [{ n }] = await sql<{ n: number }[]>`select count(*)::int as n from drizzle.__drizzle_migrations`;
  expect(n).toBeGreaterThan(0);
  await sql.end({ timeout: 5 });
  await stop();
  // The server is gone: a new connection fails.
  const after = postgres(url, { max: 1, connect_timeout: 2, onnotice: () => {} });
  await expect(after`select 1`).rejects.toBeDefined();
  await after.end({ timeout: 1 });
}, 60_000);

test('the serve CLI prints DATABASE_URL first and exits 0 on SIGTERM', async () => {
  const proc = Bun.spawn(['bun', 'scripts/test-db.ts', 'serve'], { stdout: 'pipe', stderr: 'inherit' });
  const reader = proc.stdout.getReader();
  let out = '';
  while (!out.includes('\n')) {
    const { value, done } = await reader.read();
    if (done) break;
    out += new TextDecoder().decode(value);
  }
  expect(out).toMatch(/^DATABASE_URL=postgres:\/\//);
  proc.kill('SIGTERM');
  expect(await proc.exited).toBe(0);
}, 60_000);

describe('serverAccount', () => {
  const passwd = (text: string) => () => text;

  test('runs as ourselves when not root', () => {
    expect(serverAccount(1000, '/tmp/x', passwd(''))).toBeUndefined();
    expect(serverAccount(undefined, '/tmp/x', passwd(''))).toBeUndefined();
  });

  test('as root, prefers the postgres user', () => {
    const file =
      'root:x:0:0::/root:/bin/sh\nnobody:x:65534:65534::/:/bin/false\npostgres:x:997:996::/var/lib/postgresql:/bin/sh\n';
    expect(serverAccount(0, '/tmp/x', passwd(file))).toEqual({ uid: 997, gid: 996, cwd: '/tmp/x' });
  });

  test('as root, falls back to nobody', () => {
    const file = 'root:x:0:0::/root:/bin/sh\nnobody:x:65534:65533::/:/bin/false\n';
    expect(serverAccount(0, '/tmp/x', passwd(file))).toEqual({ uid: 65534, gid: 65533, cwd: '/tmp/x' });
    expect(serverAccount(0, '/tmp/x', passwd(''))).toEqual({ uid: 65534, gid: 65534, cwd: '/tmp/x' });
  });
});

describe('run', () => {
  test('kills a command that outlives its timeout and rejects', async () => {
    const t0 = Date.now();
    await expect(run('sleep', ['5'], undefined, 100)).rejects.toThrow('timed out after 100 ms');
    expect(Date.now() - t0).toBeLessThan(2000);
  });

  test('resolves a command that exits 0 within its timeout', async () => {
    await run('true', [], undefined, 5000);
  });
});

describe('startTestDb retries', () => {
  const db: TestDb = { url: 'postgres://x', stop: async () => {} };

  test('a failed attempt is retried', async () => {
    let calls = 0;
    const start = async () => {
      calls++;
      if (calls < 3) throw new Error(`attempt ${calls}`);
      return db;
    };
    expect(await startTestDb(3, start)).toBe(db);
    expect(calls).toBe(3);
  });

  test('the last error is thrown once every attempt failed', async () => {
    let calls = 0;
    const start = async (): Promise<TestDb> => {
      throw new Error(`attempt ${++calls}`);
    };
    await expect(startTestDb(2, start)).rejects.toThrow('attempt 2');
  });
});
