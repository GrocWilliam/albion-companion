import { json } from '@sveltejs/kit';
import { createBuild } from '$lib/server/builds/builds';
import { buildBodySchema } from '$lib/server/builds/query';
import { db } from '$lib/server/db';
import { buildWriteLimiter } from '$lib/server/rate-limit';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'no-store' };
const fail = (status: number, code: string, message: string) => json({ code, message }, { status, headers });

const ERRORS = {
  unknown_item: 'An item of the build does not exist',
  slot_mismatch: 'An item is not in its own slot',
  two_handed_conflict: 'A two-handed main hand cannot be used with an off hand',
} as const;

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
  if (!buildWriteLimiter.hit(getClientAddress())) {
    return fail(429, 'rate_limited', 'Too many builds saved, try again later');
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail(400, 'invalid_body', 'Body must be valid JSON');
  }
  const parsed = buildBodySchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    return fail(400, 'invalid_body', message || 'Invalid body');
  }
  const outcome = await createBuild(db, parsed.data, parsed.data.server);
  if (!outcome.ok) return fail(400, outcome.code, ERRORS[outcome.code]);
  return json({ slug: outcome.slug }, { status: 201, headers });
};
