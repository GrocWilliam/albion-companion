// Shared helpers for scripts/backup.sh and scripts/restore.sh: running them, a BACKUP_DIR, databases to back up and
// restore into, and row counts per table. Actions and reads only: the expected values stay in the frozen tests.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createDatabase, connect, type Sql } from './db.ts';
import { makeImport } from './importer.ts';
import { ROOT } from './repo.ts';
import { migrate } from '../../../src/lib/server/db/migrate';

export type ScriptResult = { code: number; stdout: string; stderr: string };

async function runScript(args: string[], env: Record<string, string | undefined>): Promise<ScriptResult> {
  const full: Record<string, string | undefined> = { ...process.env, ...env };
  for (const k of Object.keys(full)) if (full[k] === undefined) delete full[k];
  const proc = Bun.spawn(args, { cwd: ROOT, stdout: 'pipe', stderr: 'pipe', env: full as Record<string, string> });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

/** `bash scripts/backup.sh` with the given environment (undefined removes a variable). */
export const runBackup = (env: Record<string, string | undefined>, bash = 'bash') =>
  runScript([bash, 'scripts/backup.sh'], env);

/** `bash scripts/restore.sh [file]` with DATABASE_URL set. */
export const runRestore = (databaseUrl: string, ...args: string[]) =>
  runScript(['bash', 'scripts/restore.sh', ...args], { DATABASE_URL: databaseUrl });

export const todayUtc = () => new Date().toISOString().slice(0, 10);

export const tempDir = () => mkdtempSync(join(tmpdir(), 'acceptance-backup-'));
export const removeDir = (dir: string) => rmSync(dir, { recursive: true, force: true });

/** File names in a directory (including hidden ones), sorted. */
export const filesIn = (dir: string): string[] => readdirSync(dir).sort();
export const dumpsIn = (dir: string): string[] => filesIn(dir).filter((f) => /^albion-.*\.dump$/.test(f));
export const tmpFilesIn = (dir: string): string[] => filesIn(dir).filter((f) => f.endsWith('.tmp'));
export const fileHead = (path: string, n: number): string => readFileSync(path).subarray(0, n).toString('latin1');
export const fileText = (path: string): string => readFileSync(path, 'utf8');
export const writeFile = (path: string, text: string) => writeFileSync(path, text);
export const exists = (path: string) => existsSync(path);

export function seedDumps(dir: string, names: string[]) {
  for (const n of names) writeFileSync(join(dir, n), `old ${n}`);
}

export const linesOf = (text: string): string[] => text.split('\n').filter((l) => l.trim() !== '');

/** A URL whose port nothing listens on. */
export async function closedPortUrl(): Promise<string> {
  const server = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = server.port;
  server.stop(true);
  return `postgres://postgres@127.0.0.1:${port}/albion_test`;
}

/** Database A: the served test db, with the fixture import and two builds. */
export async function prepareSource(url: string): Promise<void> {
  const imp = await makeImport(url);
  if (imp.code !== 0) throw new Error(`make import failed: ${imp.stderr}`);
  const sql = connect(url);
  try {
    for (const slug of ['bkp0001a', 'bkp0002b']) {
      await sql`insert into builds (slug, name, server, slots) values (${slug}, ${'Build ' + slug}, 'europe', '{}'::jsonb)`;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** A new database on the same server as `serverUrl`: migrated, with one extra build row, or empty and unmigrated. */
export async function newDatabase(serverUrl: string, name: string, kind: 'migrated-with-build' | 'empty'): Promise<string> {
  const url = await createDatabase(serverUrl, name);
  if (kind === 'empty') return url;
  await migrate(url);
  const sql = connect(url);
  try {
    await sql`insert into builds (slug, name, server, slots) values ('extra001', 'Extra', 'west', '{}'::jsonb)`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  return url;
}

/** Row count of every table of the public and drizzle schemas, keyed `schema.table`. */
export async function rowCountsPerTable(url: string): Promise<Record<string, number>> {
  const sql: Sql = connect(url);
  try {
    const tables = await sql<{ table_schema: string; table_name: string }[]>`
      select table_schema, table_name from information_schema.tables
      where table_schema in ('public', 'drizzle') and table_type = 'BASE TABLE' order by 1, 2`;
    const counts: Record<string, number> = {};
    for (const t of tables) {
      const r = await sql.unsafe(`select count(*)::int as n from "${t.table_schema}"."${t.table_name}"`);
      counts[`${t.table_schema}.${t.table_name}`] = r[0].n as number;
    }
    return counts;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Directory holding pg_dump, for PG_BIN. */
export const pgBinDir = (): string => dirname(Bun.which('pg_dump') ?? '/usr/lib/postgresql/16/bin/pg_dump');

/** A PATH directory with the usual tools a shell script needs, but no pg_dump / pg_restore. Returns {dir, bash}. */
export function pathWithoutPostgres(): { dir: string; bash: string } {
  const dir = tempDir();
  const tools = ['bash', 'sh', 'date', 'mkdir', 'mv', 'rm', 'ls', 'sort', 'head', 'tail', 'cat', 'dirname', 'basename',
    'printf', 'env', 'tr', 'grep', 'sed', 'awk', 'xargs', 'find', 'wc', 'tee', 'readlink', 'touch', 'cut', 'id', 'uname',
    'mktemp', 'cp', 'ln', 'chmod', 'sleep', 'uniq', 'test', 'true', 'false', 'echo', 'realpath', 'stat', 'comm', 'expr'];
  for (const t of tools) {
    const p = Bun.which(t);
    if (p) symlinkSync(p, join(dir, t));
  }
  return { dir, bash: Bun.which('bash') ?? 'bash' };
}

export const isExecutable = (path: string) => (statSync(join(ROOT, path)).mode & 0o111) !== 0;
export const repoText = (path: string) => readFileSync(join(ROOT, path), 'utf8');
export { mkdirSync, chmodSync };
