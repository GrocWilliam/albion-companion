import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { getFreshness } from '$lib/server/shell/health';
import type { RequestHandler } from './$types';

// Data freshness: when the catalog was last imported. Answers 503 with the API error shape when the database is down.
export const GET: RequestHandler = async () => {
  try {
    return json(await getFreshness(db), { headers: { 'cache-control': 'no-store' } });
  } catch {
    return json(
      { code: 'database_unavailable', message: 'The database could not be read.' },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
};
