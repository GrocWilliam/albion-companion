// Shared acceptance helpers for the Go price collector (build/collector, collector/ module). Actions and reads only.
import { existsSync, readFileSync, statSync, accessSync, constants } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './repo.ts';

export const COLLECTOR_BIN = join(ROOT, 'build', 'collector');

/** Whether `path` (default: the repository's build/collector) is an executable regular file. */
export function isExecutableFile(path = COLLECTOR_BIN): boolean {
  if (!existsSync(path) || !statSync(path).isFile()) return false;
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export type CollectorRun = {
  code: number | null;
  stdout: string;
  stderr: string;
  /** Non-empty stdout lines. */
  lines: string[];
  /** Whether the process was killed because it outlived `timeoutMs`. */
  timedOut: boolean;
  elapsedMs: number;
};

const COLLECTOR_VARS = /^(DATABASE_URL|AODP_.*|COLLECTOR_.*)$/;

/** The environment of a collector run: the process's, minus every collector variable, plus `env`. */
function collectorEnv(env: Record<string, string>): Record<string, string> {
  const base: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !COLLECTOR_VARS.test(k)) base[k] = v;
  return { ...base, ...env };
}

/** Runs build/collector with `env` until it exits (killed after `timeoutMs`). */
export async function runCollector(env: Record<string, string>, timeoutMs: number): Promise<CollectorRun> {
  const started = Date.now();
  const proc = Bun.spawn([COLLECTOR_BIN], { cwd: ROOT, env: collectorEnv(env), stdout: 'pipe', stderr: 'pipe' });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    proc.kill('SIGKILL');
  }, timeoutMs);
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);
  return { code, stdout, stderr, lines: nonEmptyLines(stdout), timedOut, elapsedMs: Date.now() - started };
}

/** Starts build/collector and returns a handle to signal it and wait for its exit. */
export function startCollector(env: Record<string, string>) {
  const proc = Bun.spawn([COLLECTOR_BIN], { cwd: ROOT, env: collectorEnv(env), stdout: 'pipe', stderr: 'pipe' });
  let stdout = '';
  void (async () => {
    const decoder = new TextDecoder();
    for await (const chunk of proc.stdout) stdout += decoder.decode(chunk, { stream: true });
  })();
  void new Response(proc.stderr).text();
  return {
    isRunning: () => proc.exitCode === null,
    sigterm: () => proc.kill('SIGTERM'),
    sigint: () => proc.kill('SIGINT'),
    /** Non-empty stdout lines received so far. */
    lines: () => nonEmptyLines(stdout),
    /** Waits (up to `ms`) until stdout has `count` `pass finished` lines; returns whether it did. */
    waitForPasses: async (count: number, ms: number): Promise<boolean> => {
      const deadline = Date.now() + ms;
      while (Date.now() < deadline) {
        if (passFinishedLines(nonEmptyLines(stdout)).length >= count) return true;
        if (proc.exitCode !== null) return passFinishedLines(nonEmptyLines(stdout)).length >= count;
        await Bun.sleep(20);
      }
      return false;
    },
    /** Exit code, or null if still running after `ms` (then killed). */
    exit: async (ms: number): Promise<number | null> => {
      const r = await Promise.race([proc.exited, Bun.sleep(ms).then(() => null)]);
      if (r === null) proc.kill('SIGKILL');
      return r;
    },
  };
}

export function nonEmptyLines(text: string): string[] {
  return text.split('\n').filter((l) => l.trim() !== '');
}

/** Parses a line as a JSON object, or null. */
export function parseJsonObject(line: string): Record<string, unknown> | null {
  try {
    const v = JSON.parse(line);
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Log lines of a run with level ERROR. */
export function errorLines(run: CollectorRun): Record<string, unknown>[] {
  return run.lines.map(parseJsonObject).filter((o): o is Record<string, unknown> => o?.level === 'ERROR');
}

/** A free TCP port below 32768 with nothing listening. */
export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const attempt = () => {
      const p = 10000 + Math.floor(Math.random() * 22000);
      const s = createServer()
        .once('error', attempt)
        .listen(p, () => s.close(() => resolve(p)));
    };
    attempt();
  });
}

/** A database URL whose port refuses connections. */
export async function closedPortDatabaseUrl(): Promise<string> {
  return `postgres://albion:albion@127.0.0.1:${await freePort()}/albion`;
}

/** Contents of collector/go.mod. */
export function goMod(): string {
  return readFileSync(join(ROOT, 'collector', 'go.mod'), 'utf8');
}

/** The `go` directive of go.mod, e.g. '1.27' ('' when missing). */
export function goDirective(): string {
  return /^go\s+(\S+)\s*$/m.exec(goMod())?.[1] ?? '';
}

/** Output of `gofmt -l <dir>` run from the repository root. */
export function gofmtList(dir: string): { code: number | null; output: string } {
  const r = spawnSync('gofmt', ['-l', dir], { cwd: ROOT, encoding: 'utf8' });
  return { code: r.status, output: (r.stdout ?? '') + (r.stderr ?? '') };
}

/** Files git tracks or would add under `path`. */
export function repoHas(path: string): boolean {
  return existsSync(join(ROOT, path));
}

/** package.json dependency names at the merge base with main (null when git cannot tell). */
export function baseDependencies(): string[] | null {
  const base = spawnSync('git', ['merge-base', 'HEAD', 'main'], { cwd: ROOT, encoding: 'utf8' });
  if (base.status !== 0) return null;
  const sha = base.stdout.trim();
  const show = spawnSync('git', ['show', `${sha}:package.json`], { cwd: ROOT, encoding: 'utf8' });
  if (show.status !== 0) return null;
  const pkg = JSON.parse(show.stdout);
  return ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].flatMap((k) =>
    Object.keys(pkg[k] ?? {}),
  );
}

// ---- #43: passes against a fake AODP and the rows they leave ----
import { connect, type Sql } from './db.ts';

/** Empties gold_prices and data_runs: the start state of a pass test. */
export async function resetCollectorData(sql: Sql): Promise<void> {
  await sql`truncate gold_prices`;
  await sql`delete from data_runs`;
}

/** The gold_prices rows of a server as epoch-ms ts and price, sorted by ts. */
export async function goldRows(sql: Sql, server?: string): Promise<{ ts: number; price: number }[]> {
  const rows = server
    ? await sql`select ts, price from gold_prices where server = ${server} order by ts`
    : await sql`select ts, price from gold_prices order by ts`;
  return rows.map((r) => ({ ts: (r.ts as Date).getTime(), price: r.price as number }));
}

export async function goldCount(sql: Sql): Promise<number> {
  return (await sql`select count(*)::int as n from gold_prices`)[0].n as number;
}

/** The stats of the collector data_runs rows, oldest first. */
export async function collectorRuns(sql: Sql): Promise<Record<string, unknown>[]> {
  const rows = await sql`select stats from data_runs where kind = 'collector' order by id`;
  return rows.map((r) => r.stats as Record<string, unknown>);
}

export { connect };

// ---- #44: watchlist setup and the price_snapshots / price_history rows a pass leaves ----

/** Empties what the collector writes (snapshots, history, gold, collector runs) and the watchlist. */
export async function resetPriceData(sql: Sql): Promise<void> {
  await sql`truncate price_snapshots, price_history, gold_prices, watchlist`;
  await sql`delete from data_runs where kind = 'collector'`;
}

/** The location ids of the `locations` table, sorted. */
export async function locationIds(sql: Sql): Promise<string[]> {
  return (await sql`select location_id from locations order by location_id`).map((r) => r.location_id as string);
}

/** Watches `itemId` in every location of the `locations` table (one watchlist row each). */
export async function watchInEveryCity(sql: Sql, itemId: string, priority: 'high' | 'normal' | 'low' = 'normal') {
  await sql`insert into watchlist (item_id, location_id, priority)
    select ${itemId}, location_id, ${priority} from locations on conflict do nothing`;
}

export async function watchlistCount(sql: Sql, itemId?: string): Promise<number> {
  const rows = itemId
    ? await sql`select count(*)::int as n from watchlist where item_id = ${itemId}`
    : await sql`select count(*)::int as n from watchlist`;
  return rows[0].n as number;
}

/** Inserts minimal `items` rows (tier 4, the id as names) for the given ids; existing ids are left alone. */
export async function insertSyntheticItems(sql: Sql, ids: string[]): Promise<void> {
  const rows = ids.map((id) => ({
    item_id: id,
    tier: 4,
    names: sql.json({ en: id, fr: id } as never),
    search_names: sql.json({ en: id.toLowerCase(), fr: id.toLowerCase() } as never),
  }));
  await sql`insert into items ${sql(rows as never)} on conflict do nothing`;
}

/** Removes `items` rows (and their watchlist rows) whose id starts with `prefix`. */
export async function removeItemsWithPrefix(sql: Sql, prefix: string): Promise<void> {
  await sql`delete from watchlist where item_id like ${prefix + '%'}`;
  await sql`delete from items where item_id like ${prefix + '%'}`;
}

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const ms = (v: unknown) => (v === null || v === undefined ? null : (v as Date).getTime());

export type SnapshotRow = {
  itemId: string;
  locationId: string;
  quality: number;
  server: string;
  sellPriceMin: number | null;
  sellPriceMinDate: number | null;
  sellPriceMax: number | null;
  sellPriceMaxDate: number | null;
  buyPriceMin: number | null;
  buyPriceMinDate: number | null;
  buyPriceMax: number | null;
  buyPriceMaxDate: number | null;
  /** Epoch ms. */
  fetchedAt: number;
};

/** price_snapshots rows (all, or of one item), prices as numbers and dates as epoch ms (or null). */
export async function snapshotRows(sql: Sql, itemId?: string): Promise<SnapshotRow[]> {
  const rows = itemId
    ? await sql`select * from price_snapshots where item_id = ${itemId} order by location_id, quality, fetched_at`
    : await sql`select * from price_snapshots order by item_id, location_id, quality, fetched_at`;
  return rows.map((r) => ({
    itemId: r.item_id,
    locationId: r.location_id,
    quality: Number(r.quality),
    server: r.server,
    sellPriceMin: num(r.sell_price_min),
    sellPriceMinDate: ms(r.sell_price_min_date),
    sellPriceMax: num(r.sell_price_max),
    sellPriceMaxDate: ms(r.sell_price_max_date),
    buyPriceMin: num(r.buy_price_min),
    buyPriceMinDate: ms(r.buy_price_min_date),
    buyPriceMax: num(r.buy_price_max),
    buyPriceMaxDate: ms(r.buy_price_max_date),
    fetchedAt: ms(r.fetched_at)!,
  }));
}

export type HistoryRow = {
  itemId: string;
  locationId: string;
  quality: number;
  server: string;
  scale: number;
  /** Epoch ms. */
  ts: number;
  avgPrice: number | null;
  itemCount: number | null;
};

/** price_history rows (all, or of one item). */
export async function historyRows(sql: Sql, itemId?: string): Promise<HistoryRow[]> {
  const rows = itemId
    ? await sql`select * from price_history where item_id = ${itemId} order by scale, location_id, quality, ts`
    : await sql`select * from price_history order by item_id, scale, location_id, quality, ts`;
  return rows.map((r) => ({
    itemId: r.item_id,
    locationId: r.location_id,
    quality: Number(r.quality),
    server: r.server,
    scale: Number(r.scale),
    ts: ms(r.ts)!,
    avgPrice: num(r.avg_price),
    itemCount: num(r.item_count),
  }));
}

/** Row count of price_snapshots or price_history, for all items or one. */
export async function priceRowCount(sql: Sql, table: 'price_snapshots' | 'price_history', itemId?: string): Promise<number> {
  const rows = itemId
    ? await sql`select count(*)::int as n from ${sql(table)} where item_id = ${itemId}`
    : await sql`select count(*)::int as n from ${sql(table)}`;
  return rows[0].n as number;
}

// ---- #45: priorities, the pass loop, rate limits and retention ----

/** The JSON stdout lines whose `msg` is `pass finished`, parsed, in order. */
/**
 * Pass start times on the collector's own clock, in epoch ms, one per `pass finished` line: the line's `time` minus its
 * `seconds` (the time since the pass started, measured on the collector clock). Independent of when the fake AODP
 * received requests, so a busy machine does not skew it.
 */
export function passStartTimes(lines: string[]): number[] {
  return passFinishedLines(lines).map((l) => Date.parse(String(l.time)) - Number(l.seconds) * 1000);
}

export function passFinishedLines(lines: string[]): Record<string, unknown>[] {
  return lines.map(parseJsonObject).filter((o): o is Record<string, unknown> => o?.msg === 'pass finished');
}

/** Watches every id in every location of the `locations` table with one priority (one statement). */
export async function watchManyInEveryCity(sql: Sql, ids: string[], priority: 'high' | 'normal' | 'low'): Promise<void> {
  await sql`insert into watchlist (item_id, location_id, priority)
    select i, l.location_id, ${priority} from unnest(${ids}::text[]) as i, locations l on conflict do nothing`;
}

/** Inserts price_snapshots rows of one key (item, location, quality, server) at the given fetched_at (epoch ms). */
export async function seedSnapshots(
  sql: Sql,
  key: { itemId: string; locationId: string; quality: number; server: string },
  fetchedAts: number[],
): Promise<void> {
  for (const at of fetchedAts)
    await sql`insert into price_snapshots (item_id, location_id, quality, server, sell_price_min, fetched_at)
      values (${key.itemId}, ${key.locationId}, ${key.quality}, ${key.server}, 1000, ${new Date(at)})`;
}

/** The fetched_at (epoch ms, ascending) of the price_snapshots rows of one key. */
export async function snapshotTimes(
  sql: Sql,
  key: { itemId: string; locationId: string; quality: number; server: string },
): Promise<number[]> {
  const rows = await sql`select fetched_at from price_snapshots where item_id = ${key.itemId}
    and location_id = ${key.locationId} and quality = ${key.quality} and server = ${key.server} order by fetched_at`;
  return rows.map((r) => (r.fetched_at as Date).getTime());
}
