// The running web app, over HTTP. run.sh starts the built server and exports its address as BASE_URL.
// Actions and reads only: the expected values stay in the frozen tests.

export function baseUrl(): string {
  const url = process.env.BASE_URL;
  if (!url) throw new Error('BASE_URL is not set: the server did not start (see run.sh output)');
  return url.replace(/\/$/, '');
}

export type Visit = { acceptLanguage?: string; cookie?: string };
export type Response302 = { status: number; location: string | null };

async function get(path: string, visit: Visit = {}): Promise<Response> {
  const headers: Record<string, string> = {};
  if (visit.acceptLanguage !== undefined) headers['accept-language'] = visit.acceptLanguage;
  if (visit.cookie !== undefined) headers.cookie = visit.cookie;
  // Bun's fetch adds no Accept-Language of its own, so "no header" really means none.
  return fetch(baseUrl() + path, { headers, redirect: 'manual' });
}

/** A visitor opens `path` (default `/`) without following redirects: the status and the Location header. */
export async function visitRoot(visit: Visit = {}, path = '/'): Promise<Response302> {
  const res = await get(path, visit);
  await res.arrayBuffer();
  return { status: res.status, location: res.headers.get('location') };
}

/** A visitor opens a page: its status and the `lang` attribute of its `<html>` tag (null when absent). */
export async function openPage(path: string, visit: Visit = {}): Promise<{ status: number; htmlLang: string | null }> {
  const res = await get(path, visit);
  const html = await res.text();
  const tag = html.match(/<html\b[^>]*>/i)?.[0] ?? '';
  const lang = tag.match(/\slang\s*=\s*["']?([^"'\s>]+)/i)?.[1] ?? null;
  return { status: res.status, htmlLang: lang };
}

/** The raw HTML the server sends for `path` (before any client-side script runs). */
export async function rawHtml(path: string, visit: Visit = {}): Promise<string> {
  return (await get(path, visit)).text();
}
