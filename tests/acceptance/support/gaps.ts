// GET /api/prices/gaps of a running app and getGameConstants from both module paths. Actions and reads only.
import { ROOT } from './repo.ts';

export type GapsReply = { status: number; body: any; items: any[] };

/** GET <base>/api/prices/gaps?<query> (raw query string without `?`). */
export async function getGaps(base: string, query: string): Promise<GapsReply> {
  const res = await fetch(`${base.replace(/\/$/, '')}/api/prices/gaps?${query}`, { signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body, items: Array.isArray(body?.items) ? body.items : [] };
}

/** getGameConstants(db, onDate) imported from `modulePath` (relative to the repo root), on the database at `url`. */
export async function gameConstantsFrom(modulePath: string, url: string, onDate: string): Promise<any> {
  const { createDb } = await import(`${ROOT}/src/lib/server/db/index.ts`);
  const mod: Record<string, any> = await import(`${ROOT}/${modulePath}`);
  if (typeof mod.getGameConstants !== 'function') throw new Error(`${modulePath} does not export getGameConstants()`);
  const db = createDb(url);
  try {
    return await mod.getGameConstants(db, onDate);
  } finally {
    await db.$client.end({ timeout: 5 });
  }
}
