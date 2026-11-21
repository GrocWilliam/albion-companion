// Shared database helpers: a test database from `bun scripts/test-db.ts serve`, SQL access to it, and reads of its
// schema. Actions and reads only: the expected values stay in the frozen tests.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate as runMigrations } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { readRepoFile, ROOT } from './repo.ts';

export type ServedDb = {
  /** First line the process printed on stdout ('' if it exited first). */
  firstLine: string;
  /** The URL from that line (`DATABASE_URL=<url>`), or '' when the line has another shape. */
  url: string;
  /** Sends SIGTERM and resolves with the exit code, or null when the process is still running after `ms`. */
  terminate: (ms: number) => Promise<number | null>;
  /** Kills the process if it is still running. */
  kill: () => void;
};

/** Starts `bun scripts/test-db.ts serve` and waits (up to `ms`) for its first stdout line. */
export async function serveTestDb(ms = 60_000): Promise<ServedDb> {
  const proc = Bun.spawn(['bun', 'scripts/test-db.ts', 'serve'], { cwd: ROOT, stdout: 'pipe', stderr: 'inherit' });
  const reader = proc.stdout.getReader();
  const decoder = new TextDecoder();
  let buffered = '';
  const firstLine = await Promise.race([
    (async () => {
      for (;;) {
        const { value, done } = await reader.read();
        if (value) buffered += decoder.decode(value, { stream: true });
        const nl = buffered.indexOf('\n');
        if (nl !== -1) return buffered.slice(0, nl);
        if (done) return buffered;
      }
    })(),
    Bun.sleep(ms).then(() => buffered),
  ]);
  // Keep draining stdout so the process never blocks on a full pipe.
  void (async () => {
    try {
      for (;;) if ((await reader.read()).done) break;
    } catch {
      /* closed */
    }
  })();
  const match = /^DATABASE_URL=(.*)$/.exec(firstLine.trim());
  return {
    firstLine,
    url: match ? match[1] : '',
    terminate: async (wait: number) => {
      proc.kill('SIGTERM');
      return Promise.race([proc.exited, Bun.sleep(wait).then(() => null)]);
    },
    kill: () => {
      if (proc.exitCode === null) proc.kill('SIGKILL');
    },
  };
}

/** A postgres.js connection to `url` (call `end()` when done). */
export function connect(url: string) {
  return postgres(url, { max: 1, onnotice: () => {}, connect_timeout: 10 });
}

export type Sql = ReturnType<typeof connect>;

/** Whether `url` accepts a connection and answers a query. */
export async function acceptsConnections(url: string): Promise<boolean> {
  const sql = connect(url);
  try {
    await sql`select 1`;
    return true;
  } catch {
    return false;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Names of the tables of the public schema, sorted. */
export async function publicTables(sql: Sql): Promise<string[]> {
  const rows = await sql<{ table_name: string }[]>`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`;
  return rows.map((r) => r.table_name);
}

/** Drizzle's migration journal table (`__drizzle_migrations`), wherever its schema, or null when missing. */
async function journalTable(sql: Sql): Promise<{ schema: string; name: string } | null> {
  const rows = await sql<{ table_schema: string; table_name: string }[]>`
    select table_schema, table_name from information_schema.tables where table_name = '__drizzle_migrations'`;
  return rows.length ? { schema: rows[0].table_schema, name: rows[0].table_name } : null;
}

/** Whether the database has drizzle's journal table. */
export async function hasJournal(sql: Sql): Promise<boolean> {
  return (await journalTable(sql)) !== null;
}

/** Number of rows in drizzle's journal (-1 when there is no journal). */
export async function journalRowCount(sql: Sql): Promise<number> {
  const t = await journalTable(sql);
  if (!t) return -1;
  const rows = await sql<{ n: number }[]>`select count(*)::int as n from ${sql(t.schema)}.${sql(t.name)}`;
  return rows[0].n;
}

/** Name of drizzle's journal table ('' when missing). */
export async function journalTableName(sql: Sql): Promise<string> {
  return (await journalTable(sql))?.name ?? '';
}

export type InsertOutcome = { ok: true } | { ok: false; code: string; message: string };

/** Postgres SQLSTATE codes, by name. */
export const SQLSTATE = {
  checkViolation: '23514',
  foreignKeyViolation: '23503',
  uniqueViolation: '23505',
  notNullViolation: '23502',
} as const;

/** Inserts one row (`columns` are SQL column names; objects and arrays become jsonb) and reports how it went. */
export async function insertRow(sql: Sql, table: string, columns: Record<string, unknown>): Promise<InsertOutcome> {
  const values = Object.fromEntries(
    Object.entries(columns).map(([k, v]) => [k, v !== null && typeof v === 'object' && !(v instanceof Date) ? sql.json(v as never) : v]),
  );
  try {
    await sql`insert into ${sql(table)} ${sql(values as Record<string, never>)}`;
    return { ok: true };
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return { ok: false, code: err.code ?? '', message: err.message ?? String(e) };
  }
}

/** One row of `table` where `column` = `value`, or undefined. */
export async function findRow(sql: Sql, table: string, column: string, value: unknown) {
  const rows = await sql`select * from ${sql(table)} where ${sql(column)} = ${value as never}`;
  return rows[0] as Record<string, unknown> | undefined;
}

/** Number of rows in `table`. */
export async function rowCount(sql: Sql, table: string): Promise<number> {
  const rows = await sql<{ n: number }[]>`select count(*)::int as n from ${sql(table)}`;
  return rows[0].n;
}

/** Empties one table (its rows only). */
export async function emptyTable(sql: Sql, table: string): Promise<void> {
  await sql`truncate ${sql(table)}`;
}

/** SQL data type (information_schema spelling, e.g. `timestamp with time zone`) and nullability of a column. */
export type ColumnInfo = { dataType: string; nullable: boolean };

/** The columns of a public table, by column name. */
export async function columnsOf(sql: Sql, table: string): Promise<Record<string, ColumnInfo>> {
  const rows = await sql<{ column_name: string; data_type: string; is_nullable: string }[]>`
    select column_name, data_type, is_nullable from information_schema.columns
    where table_schema = 'public' and table_name = ${table}`;
  return Object.fromEntries(
    rows.map((r) => [r.column_name, { dataType: r.data_type, nullable: r.is_nullable === 'YES' }]),
  );
}

/** Column names of a public table's primary key, in key order ([] when it has none). */
export async function primaryKeyColumns(sql: Sql, table: string): Promise<string[]> {
  const rows = await sql<{ column_name: string }[]>`
    select kcu.column_name from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name and kcu.constraint_schema = tc.constraint_schema
    where tc.table_schema = 'public' and tc.table_name = ${table} and tc.constraint_type = 'PRIMARY KEY'
    order by kcu.ordinal_position`;
  return rows.map((r) => r.column_name);
}

/** Creates a database on the server at `serverUrl` and returns its URL. */
export async function createDatabase(serverUrl: string, name: string): Promise<string> {
  const sql = connect(serverUrl);
  try {
    await sql.unsafe(`create database ${name}`);
  } finally {
    await sql.end({ timeout: 5 });
  }
  const u = new URL(serverUrl);
  u.pathname = `/${name}`;
  return u.toString();
}

/**
 * Migrates the database at `url` with the drizzle/ migrations up to and including `lastTag` only: the state of a
 * database before the later stories. The journal and the SQL files up to that tag are copied to a temp folder.
 */
export async function migrateUpTo(url: string, lastTag: string): Promise<void> {
  const journal = JSON.parse(readRepoFile('drizzle/meta/_journal.json')) as { entries: { tag: string }[] };
  const last = journal.entries.findIndex((e) => e.tag === lastTag);
  if (last === -1) throw new Error(`drizzle/meta/_journal.json has no migration ${lastTag}`);
  const entries = journal.entries.slice(0, last + 1);
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-migrations-'));
  try {
    mkdirSync(join(dir, 'meta'));
    writeFileSync(join(dir, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries }));
    for (const e of entries) copyFileSync(join(ROOT, 'drizzle', `${e.tag}.sql`), join(dir, `${e.tag}.sql`));
    const client = postgres(url, { max: 1, onnotice: () => {} });
    try {
      await runMigrations(drizzle(client), { migrationsFolder: dir });
    } finally {
      await client.end({ timeout: 5 });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
