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

/** Runs a command to completion; rejects with its output when it exits non-zero. */
function run(cmd: string, args: string[], as?: Account): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...as });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(' ')} exited ${code}:\n${output}`)),
    );
  });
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

/** Starts a fresh PostgreSQL server in a temp dir on a free port, creates a database and migrates it. */
export async function startTestDb(): Promise<TestDb> {
  const dir = mkdtempSync(join(tmpdir(), 'test-db-'));
  const dataDir = join(dir, 'data');
  const as = serverAccount(process.getuid?.(), dir);
  if (as) chownSync(dir, as.uid, as.gid);
  const port = await freePort();
  let started = false;
  const stop = async () => {
    if (started) {
      started = false;
      await run('pg_ctl', ['stop', '-D', dataDir, '-m', 'immediate', '-s'], as).catch(() => {});
    }
    rmSync(dir, { recursive: true, force: true });
  };
  try {
    await run('initdb', ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '--no-sync', '-E', 'UTF8'], as);
    const options = `-k ${dir} -p ${port} -c listen_addresses=localhost -c fsync=off`;
    await run('pg_ctl', ['start', '-w', '-s', '-D', dataDir, '-l', join(dir, 'postgres.log'), '-o', options], as);
    started = true;
    const admin = postgres(`postgres://postgres@localhost:${port}/postgres`, { max: 1, onnotice: () => {} });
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
