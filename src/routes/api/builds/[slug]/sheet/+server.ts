import { json } from '@sveltejs/kit';
import { statLabel } from '$lib/buildLabels';
import { getBuild } from '$lib/server/builds/builds';
import { sheetQuerySchema, slugSchema } from '$lib/server/builds/query';
import { getBuildSheet } from '$lib/server/builds/sheet';
import { config } from '$lib/server/config';
import { db } from '$lib/server/db';
import type { RequestHandler } from './$types';

const headers = { 'cache-control': 'no-store' };
const notFound = () => json({ code: 'build_not_found', message: 'No build has this slug' }, { status: 404, headers });

export const GET: RequestHandler = async ({ params, url }) => {
  const parsed = sheetQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; ');
    return json({ code: 'invalid_query', message: message || 'Invalid query' }, { status: 400, headers });
  }
  if (!slugSchema.safeParse(params.slug).success) return notFound();
  const build = await getBuild(db, params.slug);
  if (!build) return notFound();
  const { lang, city } = parsed.data;
  const sheet = await getBuildSheet(db, build, { city, now: new Date(), staleAfterHours: config.STALE_AFTER_HOURS });
  return json(
    {
      ...sheet,
      stats: sheet.stats.map((s) => ({
        theme: s.theme,
        key: s.key,
        label: statLabel(s.key, lang),
        value: s.value,
      })),
    },
    { headers },
  );
};
