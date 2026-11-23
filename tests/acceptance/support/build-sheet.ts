// The build sheet endpoint GET /api/builds/<slug>/sheet and its labels. Actions and reads only: no assertions here.
import { join } from 'node:path';
import { ROOT, readRepoFile } from './repo.ts';
import { saveBuild } from './builds-api.ts';

export type SheetReply = { status: number; headers: Headers; body: any };

/** GET /api/builds/<slug>/sheet<query> (query with its `?`). */
export async function getSheet(base: string, slug: string, query = ''): Promise<SheetReply> {
  const res = await fetch(`${base.replace(/\/$/, '')}/api/builds/${slug}/sheet${query}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, headers: res.headers, body };
}

/** Saves a build (from a distinct client address is not needed: few posts) and returns its slug. */
export async function saveAndGetSlug(
  base: string,
  server: string,
  slots: Record<string, { itemId: string; quality: number }>,
): Promise<string> {
  const r = await saveBuild(base, { name: 'Sheet', server, slots });
  if (r.status !== 201) throw new Error(`could not save the build: ${r.status} ${r.text}`);
  return r.body.slug as string;
}

export const catalog = (lang: 'en' | 'fr'): Record<string, string> => JSON.parse(readRepoFile(`messages/${lang}.json`));

/** The cost item of a slot in a sheet body. */
export const costItem = (body: any, itemId: string) => body?.cost?.items?.find((i: any) => i.itemId === itemId);

/** statLabel/themeLabel of src/lib/buildLabels.ts. */
export async function labels(): Promise<{
  statLabel: (k: string, l: string) => string;
  themeLabel: (t: string, l: string) => string;
}> {
  return (await import(join(ROOT, 'src/lib/buildLabels.ts'))) as any;
}
