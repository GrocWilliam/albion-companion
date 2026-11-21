// The shared page layout (header, footer, language switch, server selector), read from the HTML the server sends.
// Actions and reads only: the expected values stay in the frozen tests.
import { baseUrl } from './app.ts';

export type Page = { status: number; html: string };

/** A visitor opens `path` (cookie header optional): status and HTML. */
export async function getPage(path: string, cookie?: string): Promise<Page> {
  const res = await fetch(baseUrl() + path, { headers: cookie ? { cookie } : {}, redirect: 'manual' });
  return { status: res.status, html: await res.text() };
}

function decode(text: string): string {
  return text
    .replace(/&#0*39;|&apos;|&#x27;/g, "'")
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** The visible text of the page, tags removed, entities decoded, whitespace collapsed. */
export function visibleText(page: Page): string {
  const body = page.html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ');
  return decode(body).replace(/\s+/g, ' ');
}

type Element = { attrs: Record<string, string>; inner: string };

function element(page: Page, testid: string): Element | null {
  const open = new RegExp(`<([a-zA-Z0-9]+)((?:\\s[^>]*?)?\\sdata-testid=["']${testid}["'][^>]*)>`).exec(page.html);
  if (!open) return null;
  const attrs: Record<string, string> = {};
  for (const m of open[2].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"|([\w:-]+)\s*=\s*'([^']*)'/g))
    attrs[m[1] ?? m[3]] = decode(m[2] ?? m[4]);
  const rest = page.html.slice(open.index + open[0].length);
  const close = rest.search(new RegExp(`</${open[1]}>`, 'i'));
  return { attrs, inner: close === -1 ? '' : rest.slice(0, close) };
}

/** Whether an element with this data-testid is in the page. */
export function hasTestId(page: Page, testid: string): boolean {
  return element(page, testid) !== null;
}

/** The `href` of the element with this data-testid (null when absent). */
export function hrefOf(page: Page, testid: string): string | null {
  return element(page, testid)?.attrs.href ?? null;
}

/** The text of the element with this data-testid (null when absent). */
export function textOf(page: Page, testid: string): string | null {
  const el = element(page, testid);
  return el ? decode(el.inner.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() : null;
}

/** The value of the selected option of the server selector (null when none or absent). */
export function selectedServer(page: Page): string | null {
  const el = element(page, 'header-server-select');
  if (!el) return null;
  for (const m of el.inner.matchAll(/<option\b([^>]*)>/gi)) {
    if (/(^|\s)selected(\s|=|$|\/)/.test(m[1])) return /value\s*=\s*["']([^"']*)["']/.exec(m[1])?.[1] ?? null;
  }
  return null;
}

/** The values of the options of the server selector, in order. */
export function serverOptions(page: Page): string[] {
  const el = element(page, 'header-server-select');
  return el ? [...el.inner.matchAll(/<option\b[^>]*value\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1]) : [];
}
