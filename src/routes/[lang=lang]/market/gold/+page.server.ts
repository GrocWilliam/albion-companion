import { db } from '$lib/server/db';
import { getGold } from '$lib/server/market/gold';
import { periodRange, periodSchema } from '$lib/server/market/period';
import { serverFrom } from '$lib/server/request';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, cookies }) => {
  const period = periodSchema.parse(url.searchParams.get('period') ?? undefined);
  const { from, to } = periodRange(period);
  try {
    const points = await getGold(db, { from, to, server: serverFrom(cookies) });
    return {
      period,
      from: from.getTime(),
      to: to.getTime(),
      points: points.map((p) => ({ t: Date.parse(p.ts), v: p.price })),
      error: null,
    };
  } catch (error) {
    console.error('gold prices failed:', error);
    return { period, from: from.getTime(), to: to.getTime(), points: [], error: 'db_unavailable' as const };
  }
};
