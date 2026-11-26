// Test PostgreSQL servers from the PostgreSQL 16 binaries on PATH (initdb + pg_ctl): no Docker, no database package.
//
//   import { startTestDb } from '../scripts/test-db';
//   const { url, stop } = await startTestDb();   // a migrated database on a free port
//
//   bun scripts/test-db.ts serve                  // prints `DATABASE_URL=<url>`, runs until SIGTERM/SIGINT
import { spawn } from 'node:child_process';
import { chownSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import postgres from 'postgres';
import { migrate } from '../src/lib/server/db/migrate';

export type TestDb = { url: string; stop: () => Promise<void> };

const DB_NAME = 'albion_test';

/** The identity PostgreSQL's binaries run under: they refuse to run as root, so root uses another user. */
export type Account = { uid: number; gid: number; cwd: string };

/**
 * `undefined` when not root (run as ourselves). As root (CI containers), the `postgres` user if it exists, else
 * `nobody`, read from a passwd file.
 */
export function serverAccount(
  uid: number | undefined,
  dir: string,
  passwd = () => readFileSync('/etc/passwd', 'utf8'),
): Account | undefined {
  if (uid !== 0) return undefined;
  const users = new Map<string, { uid: number; gid: number }>();
  for (const line of passwd().split('\n')) {
    const [name, , u, g] = line.split(':');
    if (name && u && g) users.set(name, { uid: Number(u), gid: Number(g) });
  }
  const user = users.get('postgres') ?? users.get('nobody') ?? { uid: 65534, gid: 65534 };
  return { ...user, cwd: dir };
}

/**
 * Runs a command to completion; rejects with its output when it exits non-zero, or kills it and rejects once
 * `timeoutMs` has passed (a hung step must fail fast enough for `startTestDb` to retry within the hook budget).
 */
export function run(cmd: string, args: string[], as?: Account, timeoutMs = 0): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...as });
    let output = '';
    const timer =
      timeoutMs > 0
        ? setTimeout(() => {
            child.kill('SIGKILL');
            reject(new Error(`${cmd} ${args.join(' ')} timed out after ${timeoutMs} ms:\n${output}`));
          }, timeoutMs)
        : undefined;
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited ${code}:\n${output}`));
    });
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Whether a process with this pid is still running. `kill(pid, 0)` alone is not enough: a zombie (exited but not yet
 * reaped by its parent, which is init when the postmaster was re-parented) still answers it, so a zombie counts as gone.
 */
export function alive(pid: number, stat = (p: number) => readFileSync(`/proc/${p}/stat`, 'utf8')): boolean {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    // "pid (comm) state ...": comm may hold spaces or parentheses, so the state follows the last ')'.
    const text = stat(pid);
    return text.slice(text.lastIndexOf(')') + 2).charAt(0) !== 'Z';
  } catch {
    return true; // no /proc: kill(pid, 0) was the answer
  }
}

/**
 * Stops the server in immediate mode and returns once its postmaster has exited. The postmaster's pid comes from
 * postmaster.pid and is polled every 20 ms: `pg_ctl stop` polls once a second, and on a loaded machine that alone
 * made a stop take seconds. pg_ctl is the fallback when the pid cannot be signalled or the postmaster stays alive.
 */
async function stopServer(dataDir: string, as: Account | undefined): Promise<void> {
  let pid = 0;
  try {
    pid = Number(readFileSync(join(dataDir, 'postmaster.pid'), 'utf8').split('\n')[0]);
  } catch {
    /* no pid file: fall through to pg_ctl */
  }
  if (pid > 0 && alive(pid)) {
    try {
      process.kill(pid, 'SIGQUIT');
    } catch {
      /* exited meanwhile */
    }
    const deadline = Date.now() + 10_000;
    while (alive(pid) && Date.now() < deadline) await sleep(20);
    if (!alive(pid)) return;
  }
  await run('pg_ctl', ['stop', '-D', dataDir, '-m', 'immediate', '-s'], as).catch(() => {});
}

/** Background removals still running, awaited by `removalsDone()`. */
const pendingRemovals = new Set<Promise<void>>();

/**
 * Removes a stopped server's temp dir in the background: deleting its ~40 MB data dir synchronously took seconds on a
 * loaded CI disk, which made `stop()` slow although the server was already gone. A detached `rm -rf` outlives this
 * process, which matters because `bun test` exits without firing `process.on('exit')`.
 */
export function removeLater(dir: string): void {
  const child = spawn('rm', ['-rf', '--', dir], { detached: true, stdio: 'ignore' });
  const done = new Promise<void>((resolve) => {
    child.on('error', () => {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      resolve();
    });
    child.on('close', () => resolve());
  }).finally(() => pendingRemovals.delete(done));
  pendingRemovals.add(done);
  child.unref();
}

/** Resolves once every background removal started so far has finished. */
export async function removalsDone(): Promise<void> {
  await Promise.all(pendingRemovals);
}

/** A TCP port free on localhost right now (never 10080, which browsers refuse). */
export async function freePort(): Promise<number> {
  for (;;) {
    const port = await new Promise<number>((resolve, reject) => {
      const server = createServer();
      server.once('error', reject);
      server.listen(0, 'localhost', () => {
        const address = server.address();
        const p = typeof address === 'object' && address ? address.port : 0;
        server.close(() => resolve(p));
      });
    });
    if (port !== 10080) return port;
  }
}

/** Attempts of `startTestDb`: a port taken between `freePort` and the bind, or a step hung on a loaded box, retries. */
const START_ATTEMPTS = 3;

/**
 * Starts a fresh PostgreSQL server in a temp dir on a free port, creates a database and migrates it. Each step is
 * bounded, and a failed attempt is cleaned up and retried on a new port and dir.
 */
export async function startTestDb(attempts = START_ATTEMPTS, start = startOnce): Promise<TestDb> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await start();
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

async function startOnce(): Promise<TestDb> {
  const dir = mkdtempSync(join(tmpdir(), 'test-db-'));
  const dataDir = join(dir, 'data');
  const as = serverAccount(process.getuid?.(), dir);
  if (as) chownSync(dir, as.uid, as.gid);
  const port = await freePort();
  let started = false;
  const stop = async () => {
    if (started) {
      started = false;
      await stopServer(dataDir, as);
    }
    removeLater(dir);
  };
  try {
    await run('initdb', ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--no-sync', '-E', 'UTF8'], as, 45_000);
    const options = `-k ${dir} -p ${port} -c listen_addresses=localhost -c fsync=off`;
    // pid file written as soon as pg_ctl forks: a timed-out start is still stopped by `stop()`.
    started = true;
    const log = join(dir, 'postgres.log');
    await run('pg_ctl', ['start', '-w', '-t', '30', '-s', '-D', dataDir, '-l', log, '-o', options], as, 40_000);
    const admin = postgres(`postgres://postgres@localhost:${port}/postgres`, {
      max: 1,
      connect_timeout: 10,
      onnotice: () => {},
    });
    try {
      await admin.unsafe(`create database ${DB_NAME}`);
    } finally {
      await admin.end({ timeout: 5 });
    }
    const url = `postgres://postgres@localhost:${port}/${DB_NAME}`;
    await migrate(url);
    return { url, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

async function serve(): Promise<void> {
  const { url, stop } = await startTestDb();
  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    await stop();
    await removalsDone();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  console.log(`DATABASE_URL=${url}`);
  // Keep the process alive until a signal arrives.
  setInterval(() => {}, 1 << 30);
}

if (import.meta.main) {
  const command = process.argv[2];
  if (command !== 'serve') {
    console.error('usage: bun scripts/test-db.ts serve');
    process.exit(2);
  }
  serve().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
