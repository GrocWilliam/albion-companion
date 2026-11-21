import { json } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { pingDb } from '$lib/server/shell/health';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const up = await pingDb(db);
  return json({ status: up ? 'ok' : 'down' }, { status: up ? 200 : 503, headers: { 'cache-control': 'no-store' } });
};
