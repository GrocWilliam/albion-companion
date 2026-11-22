import { json } from '@sveltejs/kit';
import { evaluateCraftRequest } from '$lib/server/crafting/evaluate';
import { craftBodySchema } from '$lib/server/crafting/query';
import { db } from '$lib/server/db';
import { craftEvaluateLimiter } from '$lib/server/rate-limit';
import { serverFrom } from '$lib/server/request';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'no-store' };
const fail = (status: number, code: string, message: string) => json({ code, message }, { status, headers });

const ERRORS = {
  recipe_not_found: [404, 'The item has no recipe'],
  recipe_cycle: [400, 'The recipe chain loops on itself'],
  constants_missing: [500, 'Game constants are missing'],
} as const;

export const POST: RequestHandler = async ({ request, cookies, getClientAddress }) => {
  if (!craftEvaluateLimiter.hit(getClientAddress())) {
    return fail(429, 'rate_limited', 'Too many craft evaluations, try again later');
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return fail(400, 'invalid_body', 'Body must be valid JSON');
  }
  const parsed = craftBodySchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ');
    return fail(400, 'invalid_body', message || 'Invalid body');
  }
  const { server, ...input } = parsed.data;
  const outcome = await evaluateCraftRequest(db, input, server ?? serverFrom(cookies), new Date());
  if (!outcome.ok) {
    const [status, message] = ERRORS[outcome.code];
    return fail(status, outcome.code, message);
  }
  return json(outcome.result, { headers });
};
