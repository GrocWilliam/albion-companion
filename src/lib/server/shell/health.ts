// Database liveness for GET /health, and data freshness for GET /api/health.
import { inArray, max, sql } from 'drizzle-orm';
import { config } from '../config';
import type { Db } from '../db';
import { dataRuns } from '../db/schema';

/** Anything that can run a raw SQL query (the drizzle client of lib/server/db). */
export type Pingable = { execute: (query: ReturnType<typeof sql>) => PromiseLike<unknown> };

/** True when the database answers `select 1` within `timeoutMs`; never throws. */
export async function pingDb(db: Pingable, timeoutMs = 3000): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve(db.execute(sql`select 1`)).then(() => true), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export type Freshness = {
  /** ISO 8601 `finished_at` of the latest data_runs row of kind `import`, or null when there is none. */
  lastImportAt: string | null;
  /** ISO 8601 `finished_at` of the latest data_runs row of kind `collector`, or null when there is none. */
  lastCollectorPassAt: string | null;
  /** Hours after which the data counts as stale (config STALE_AFTER_HOURS). */
  staleAfterHours: number;
};

/** The data freshness reported by GET /api/health. Throws when the database cannot be read. */
export async function getFreshness(db: Db): Promise<Freshness> {
  // One query: parallel queries on a failing pool made page loads hang when the database is down.
  const rows = await db
    .select({ kind: dataRuns.kind, finishedAt: max(dataRuns.finishedAt) })
    .from(dataRuns)
    .where(inArray(dataRuns.kind, ['import', 'collector']))
    .groupBy(dataRuns.kind);
  const latestOf = (kind: 'import' | 'collector') => rows.find((r) => r.kind === kind)?.finishedAt ?? null;
  const latest = latestOf('import');
  const collector = latestOf('collector');
  return {
    lastImportAt: latest ? latest.toISOString() : null,
    lastCollectorPassAt: collector ? collector.toISOString() : null,
    staleAfterHours: config.STALE_AFTER_HOURS,
  };
}
