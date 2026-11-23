import { json } from '@sveltejs/kit';
import { getBuild } from '$lib/server/builds/builds';
import { slugSchema } from '$lib/server/builds/query';
import { db } from '$lib/server/db';
import type { RequestHandler } from './$types';

const notFound = () => json({ code: 'build_not_found', message: 'No build has this slug' }, { status: 404 });

// GET only: saved builds are immutable (no PUT/PATCH/DELETE).
export const GET: RequestHandler = async ({ params }) => {
  if (!slugSchema.safeParse(params.slug).success) return notFound();
  const build = await getBuild(db, params.slug);
  if (!build) return notFound();
  return json({ ...build, createdAt: build.createdAt.toISOString() });
};
