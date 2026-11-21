// Data freshness as GET /api/health reports it: the HTTP call, and recording a collector run in data_runs.
// Actions and reads only: the expected values stay in the frozen tests.
import { insertRow, type Sql } from './db.ts';

export type ApiHealth = { status: number; body: Record<string, any> | null };

/** Requests GET <base>/api/health and returns its status and JSON body (null when the body is not JSON). */
export async function getApiHealth(base: string): Promise<ApiHealth> {
  const res = await fetch(`${base.replace(/\/$/, '')}/api/health`, { signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: Record<string, any> | null = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body };
}

/** A collector pass that finished at `finishedAt`, recorded as a data_runs row of kind `collector`. */
export async function recordCollectorRun(sql: Sql, finishedAt: Date): Promise<void> {
  const out = await insertRow(sql, 'data_runs', { kind: 'collector', finished_at: finishedAt, stats: {} });
  if (!out.ok) throw new Error(`could not record the collector run: ${out.message}`);
}
