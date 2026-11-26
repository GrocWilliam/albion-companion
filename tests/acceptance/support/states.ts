// Screen states (empty / error) of /market, /craft and /builds/compare: reads on the server-rendered HTML.
// Actions and reads only: the expected values stay in the frozen tests.
import { elements, hasTestId, textOf, type Page } from './build-editor.ts';

export { hasTestId, textOf, type Page };

/** GET <base><path> (no redirect following), the preference cookie of the server set. */
export async function openPath(base: string, path: string): Promise<Page> {
  const res = await fetch(base.replace(/\/$/, '') + path, {
    headers: { cookie: 'server=europe' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  });
  return { status: res.status, html: await res.text() };
}

/** The role attribute of the first element with this test id. */
export const roleOf = (page: Page, testid: string): string | null => elements(page.html, testid)[0]?.attrs.role ?? null;

/** The hrefs of the links inside the element with this test id (or on it). */
export function linksIn(page: Page, testid: string): string[] {
  const el = elements(page.html, testid)[0];
  if (!el) return [];
  const own = el.attrs.href ? [el.attrs.href] : [];
  const inner = [...el.inner.matchAll(/<a\b[^>]*\shref=["']([^"']*)["']/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  return [...own, ...inner];
}
