// The ornaments and PageHeading (#152) seen from the acceptance tests: source files, page HTML, and measures in a
// browser page. Actions and reads only: the expected values stay in the frozen tests.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AuditPage } from './a11y-audit.ts';

const ROOT = join(import.meta.dir, '../../..');

/** A repository file's text ('' when missing). */
export function readSource(rel: string): string {
  const p = join(ROOT, rel);
  return existsSync(p) ? readFileSync(p, 'utf8') : '';
}

export const ORNAMENT_FILES = [
  'src/lib/ui/ornaments/Flourish.svelte',
  'src/lib/ui/ornaments/Corner.svelte',
  'src/lib/ui/ornaments/MapBackground.svelte',
];

/** Every `http...` URL found in a source text. */
export function urlsIn(src: string): string[] {
  return src.match(/https?:\/\/[^\s"'<>)]*/g) ?? [];
}

export function hasCc0Comment(src: string): boolean {
  return /<!--[\s\S]*?CC0[\s\S]*?-->/.test(src);
}

export function hasHexColour(src: string): boolean {
  return /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{4}\b|#[0-9a-fA-F]{3}\b/.test(src);
}

export function hasAriaHiddenSvg(src: string): boolean {
  return /<svg\b[^>]*\baria-hidden="true"/.test(src);
}

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

export type Heading = { count: number; text: string; followedBySvg: boolean };

/** The `<h1` elements of a page HTML: how many, the first one's text, and whether a decorative SVG follows it. */
export function headingOf(html: string): Heading {
  const count = (html.match(/<h1\b/g) ?? []).length;
  const m = /<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(html);
  if (!m) return { count, text: '', followedBySvg: false };
  const text = decode(m[1].replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
  const after = html.slice(m.index + m[0].length);
  return { count, text, followedBySvg: /<svg\b[^>]*\baria-hidden="true"/.test(after) };
}

/** Opening tags of every aria-hidden SVG of an HTML, with the number of `<path` in each. */
export function ariaHiddenSvgs(html: string): { tag: string; paths: number }[] {
  const out: { tag: string; paths: number }[] = [];
  const re = /<svg\b[^>]*\baria-hidden="true"[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const end = html.indexOf('</svg>', m.index);
    const inner = html.slice(m.index, end < 0 ? undefined : end);
    out.push({ tag: m[0], paths: (inner.match(/<path\b/g) ?? []).length });
  }
  return out;
}

/** The aria-hidden SVG tags of `html` that appear in none of `others`, with at least `minPaths` paths. */
export function svgsOnlyIn(html: string, others: string[], minPaths = 3): string[] {
  const known = new Set(others.flatMap((o) => ariaHiddenSvgs(o).map((s) => s.tag)));
  return ariaHiddenSvgs(html)
    .filter((s) => s.paths >= minPaths && !known.has(s.tag))
    .map((s) => s.tag);
}


export type Snapshot = { colours: string[]; table: { x: number; y: number; w: number; h: number } };

/** Computed text colours of the routes table's elements and its box, with big SVGs (the map) hidden or not. */
export async function routesSnapshot(page: AuditPage, hideMap: boolean): Promise<{ snap: Snapshot; mapCount: number }> {
  return page.evaluate(
    ({ hideMap, testid }) => {
      const d = (globalThis as any).document;
      const big = [...d.querySelectorAll('svg[aria-hidden="true"]')].filter((s: any) => {
        const r = s.getBoundingClientRect();
        return r.width >= 300 && r.height >= 200;
      });
      if (hideMap) for (const s of big as any[]) s.style.display = 'none';
      const table = d.querySelector(`[data-testid="${testid}"]`);
      const els = [table, ...table.querySelectorAll('*')];
      const colours = els.map((e: any) => (globalThis as any).getComputedStyle(e).color);
      const r = table.getBoundingClientRect();
      return { snap: { colours, table: { x: r.x, y: r.y, w: r.width, h: r.height } }, mapCount: big.length };
    },
    { hideMap, testid: 'routes-table' },
  );
}

export type CornerReport = { cardFound: boolean; corners: Record<'tl' | 'tr' | 'bl' | 'br', boolean> };

/**
 * Looks at the scroll card (the nearest `bg-parchment` ancestor of `inside`'s element) and tells which of its four
 * corners hold a visible aria-hidden SVG whose box touches that corner (within `tol` px).
 */
export async function scrollCardCorners(page: AuditPage, inside: string, tol: number): Promise<CornerReport> {
  return page.evaluate(
    ({ inside, tol }) => {
      const d = (globalThis as any).document;
      const none = { cardFound: false, corners: { tl: false, tr: false, bl: false, br: false } };
      let card = d.querySelector(`[data-testid="${inside}"]`);
      while (card && !String(card.getAttribute('class') ?? '').split(/\s+/).includes('bg-parchment')) card = card.parentElement;
      if (!card) return none;
      const c = card.getBoundingClientRect();
      const svgs = [...card.querySelectorAll('svg[aria-hidden="true"]')].filter((s: any) => {
        const st = (globalThis as any).getComputedStyle(s);
        const r = s.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden' && Number(st.opacity) > 0;
      });
      const near = (a: number, b: number) => Math.abs(a - b) <= tol;
      const has = (fx: (r: any) => boolean) => svgs.some((s: any) => fx(s.getBoundingClientRect()));
      return {
        cardFound: true,
        corners: {
          tl: has((r) => near(r.left, c.left) && near(r.top, c.top)),
          tr: has((r) => near(r.right, c.right) && near(r.top, c.top)),
          bl: has((r) => near(r.left, c.left) && near(r.bottom, c.bottom)),
          br: has((r) => near(r.right, c.right) && near(r.bottom, c.bottom)),
        },
      };
    },
    { inside, tol },
  );
}
