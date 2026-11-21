// Database liveness for GET /health, and data freshness for GET /api/health.
import { desc, eq, sql } from 'drizzle-orm';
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
  /** Collector passes are not recorded yet by this module: always null. */
  lastCollectorPassAt: null;
  /** Hours after which the data counts as stale (config STALE_AFTER_HOURS). */
  staleAfterHours: number;
};

/** The data freshness reported by GET /api/health. Throws when the database cannot be read. */
export async function getFreshness(db: Db): Promise<Freshness> {
  const [latest] = await db
    .select({ finishedAt: dataRuns.finishedAt })
    .from(dataRuns)
    .where(eq(dataRuns.kind, 'import'))
    .orderBy(desc(dataRuns.finishedAt))
    .limit(1);
  return {
    lastImportAt: latest ? latest.finishedAt.toISOString() : null,
    lastCollectorPassAt: null,
    staleAfterHours: config.STALE_AFTER_HOURS,
  };
}
