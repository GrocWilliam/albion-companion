import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  audit,
  describeViolations,
  fetchHtml,
  openForAudit,
  pageNamed,
  startAuditStack,
  type AuditStack,
} from '../support/a11y-audit.ts';
import {
  headingOf,
  hasAriaHiddenSvg,
  hasCc0Comment,
  hasHexColour,
  ORNAMENT_FILES,
  readSource,
  routesSnapshot,
  scrollCardCorners,
  svgsOnlyIn,
  urlsIn,
} from '../support/ornaments.ts';

let stack: AuditStack;
beforeAll(async () => {
  stack = await startAuditStack();
}, 240_000);
afterAll(async () => {
  await stack?.stop();
}, 60_000);

describe('the ornaments are original, decorative inline SVG', () => {
  for (const file of ORNAMENT_FILES) {
    const name = file.split('/').pop()!;
    test(`${name}: inline aria-hidden svg and a CC0 comment`, () => {
      const src = readSource(file);
      expect(src).not.toBe('');
      expect(src).toContain('<svg');
      expect(hasAriaHiddenSvg(src)).toBe(true);
      expect(hasCc0Comment(src)).toBe(true);
    });
    test(`${name}: no image, link, external URL, animation or hex colour`, () => {
      const src = readSource(file);
      expect(src).not.toBe('');
      expect(src).not.toContain('<image');
      expect(src).not.toContain('<img');
      expect(src).not.toContain('href=');
      expect(urlsIn(src).filter((u) => u !== 'http://www.w3.org/2000/svg')).toEqual([]);
      expect(src.toLowerCase()).not.toContain('animate');
      expect(hasHexColour(src)).toBe(false);
    });
  }
  test('the new components are exported from $lib/ui', () => {
    const index = readSource('src/lib/ui/index.ts');
    for (const n of ['Flourish', 'Corner', 'MapBackground', 'PageHeading']) expect(index).toContain(n);
  });
});

describe('every page has one h1 from PageHeading followed by a decorative SVG', () => {
  const titles: Record<string, string> = {
    home: 'common_app_name',
    about: 'common_about_title',
    market: 'common_nav_market',
    gold: 'market_gold_title',
    routes: 'market_routes_title',
    craft: 'common_nav_forge',
    ranking: 'craft_ranking_title',
    builds: 'common_nav_armory',
    editor: 'builds_editor_title',
    compare: 'builds_compare_title',
  };
  const names = [
    'home', 'about', 'market', 'gold', 'routes', 'item', 'craft', 'ranking', 'builds', 'editor', 'saved build', 'compare',
  ];
  for (const name of names) {
    test(`the ${name} page`, async () => {
      const p = pageNamed(stack, name);
      const html = await fetchHtml(stack.baseUrl, `/en${p.path === '/' ? '' : p.path}`);
      const h = headingOf(html);
      expect(h.count).toBe(1);
      expect(h.text).not.toBe('');
      const key = titles[name];
      if (key) {
        const catalog = JSON.parse(readSource('messages/en.json'));
        expect(h.text).toBe(catalog[key]);
      }
      expect(h.followedBySvg).toBe(true);
    });
  }
  test('the themed 404', async () => {
    const html = await fetchHtml(stack.baseUrl, '/en/does-not-exist');
    const h = headingOf(html);
    expect(h.count).toBe(1);
    expect(h.text).not.toBe('');
    expect(h.followedBySvg).toBe(true);
  });
});

describe('the map background is on Trade Routes only', () => {
  test('/en/market/routes has the map, /en/market does not', async () => {
    const routes = await fetchHtml(stack.baseUrl, '/en/market/routes?kind=item&q=T4_BAG');
    const others = await Promise.all(['/en/about', '/en/market/gold'].map((p) => fetchHtml(stack.baseUrl, p)));
    const market = await fetchHtml(stack.baseUrl, '/en/market');
    const maps = svgsOnlyIn(routes, others);
    expect(maps.length).toBeGreaterThan(0);
    for (const tag of maps) expect(market).not.toContain(tag);
  });
});

describe('the map does not change the routes table (browser)', () => {
  test('same text colours, same table box, zero axe violations', async () => {
    const { page, close } = await stack.openPage('en');
    try {
      await openForAudit(stack, page, 'en', '/market/routes?kind=item&q=T4_BAG', ['routes-table']);
      const withMap = await routesSnapshot(page, false);
      expect(withMap.mapCount).toBeGreaterThan(0);
      const violations = await audit(page);
      expect(violations, describeViolations(violations)).toEqual([]);
      const without = await routesSnapshot(page, true);
      expect(without.snap.colours).toEqual(withMap.snap.colours);
      for (const k of ['x', 'y', 'w', 'h'] as const) {
        expect(Math.abs(without.snap.table[k] - withMap.snap.table[k])).toBeLessThanOrEqual(1);
      }
    } finally {
      await close();
    }
  });
});

describe('the scroll card shows four corners (browser)', () => {
  test('saved build sheet: a visible corner in each corner of the card, axe clean', async () => {
    const { page, close } = await stack.openPage('en');
    try {
      const p = pageNamed(stack, 'saved build');
      await openForAudit(stack, page, 'en', p.path, [p.testid]);
      const r = await scrollCardCorners(page, 'build-ip', 2);
      expect(r.cardFound).toBe(true);
      expect(r.corners).toEqual({ tl: true, tr: true, bl: true, br: true });
      const violations = await audit(page);
      expect(violations, describeViolations(violations)).toEqual([]);
    } finally {
      await close();
    }
  });
});
