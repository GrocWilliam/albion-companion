import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { formatViolations, runAxe } from '../../support/a11y.ts';
import { hasEmberFocusRing, inVisualOrder, tabWalk } from '../../support/keyboard.ts';
import { longMotions } from '../../support/motion.ts';
import { doc, openHtml, startBrowser, tabToFirst } from '../support/pages.ts';
import type { Browser } from '../../support/browser.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type P = any;
let browser: Browser;
beforeAll(async () => {
  browser = await startBrowser();
}, 60000);
afterAll(async () => {
  await browser?.close();
}, 60000);

const root = join(import.meta.dir, '../../..');

describe('axe-core dependency', () => {
  test('axe-core is a devDependency, locked and installed; playwright-core is not a dependency', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.devDependencies['axe-core']).toBeTruthy();
    expect(pkg.dependencies?.['axe-core']).toBeUndefined();
    expect(pkg.dependencies?.['playwright-core']).toBeUndefined();
    expect(pkg.devDependencies['playwright-core']).toBeUndefined();
    const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'));
    expect(lock.packages['node_modules/axe-core']).toBeTruthy();
    expect(existsSync(join(root, 'node_modules/axe-core/axe.min.js'))).toBe(true);
  });
});

describe('runAxe', () => {
  test('reports image-alt for an image without alternative text', async () => {
    const page = await openHtml(
      browser,
      '<html lang="en"><head><title>t</title></head><body><main><img src="data:image/png;base64,iVBORw0KGgo="></main></body></html>'
    );
    const violations = await runAxe(page as P);
    expect(violations.map((v: { id: string }) => v.id)).toContain('image-alt');
    expect(formatViolations(violations)).toContain('image-alt');
    await page.close();
  });

  test('returns [] for an accessible page', async () => {
    const page = await openHtml(
      browser,
      '<html lang="en"><head><title>t</title></head><body><main><h1>Hi</h1></main></body></html>'
    );
    expect(await runAxe(page as P)).toEqual([]);
    await page.close();
  });

  test('does not run AAA rules (4.54 contrast passes)', async () => {
    const page = await openHtml(
      browser,
      doc('<main><h1>Hi</h1><p style="color:#767676;background:#fff">text</p></main>')
    );
    expect(await runAxe(page as P)).toEqual([]);
    await page.close();
  });

  test('source injects axe from a path and disables nothing', () => {
    const src = readFileSync(join(root, 'tests/support/a11y.ts'), 'utf8');
    expect(src).not.toContain('disableRules');
    expect(src).not.toMatch(/rules\s*:/);
    expect(src).toContain('axe-core/axe.min.js');
    expect(src).toMatch(/addScriptTag\(\s*\{\s*path/);
  });
});

describe('tabWalk', () => {
  test('visits the tabbable buttons in order and skips tabindex=-1 and disabled', async () => {
    const page = await openHtml(
      browser,
      doc(
        '<main><button data-testid="a">A</button> <button data-testid="b">B</button> <button data-testid="c">C</button>' +
          '<button tabindex="-1" data-testid="d">D</button><input disabled></main>'
      )
    );
    const entries = await tabWalk(page as P, 20);
    expect(entries.map((e: { text: string }) => e.text)).toEqual(['A', 'B', 'C']);
    expect(entries.map((e: { testid: string }) => e.testid)).toEqual(['a', 'b', 'c']);
    expect(entries.every((e: { tag: string }) => e.tag.toLowerCase() === 'button')).toBe(true);
    for (const e of entries) {
      const box = await page.locator(`[data-testid="${e.testid}"]`).boundingBox();
      expect(e.box.x).toBeCloseTo(box!.x, 0);
      expect(e.box.y).toBeCloseTo(box!.y, 0);
      expect(e.box.width).toBeCloseTo(box!.width, 0);
      expect(e.box.height).toBeCloseTo(box!.height, 0);
    }
    await page.close();
  });
});

describe('hasEmberFocusRing', () => {
  async function ring(style: string): Promise<boolean> {
    const page = await openHtml(browser, doc(`<main><button style="${style}">A</button></main>`));
    await tabToFirst(page);
    const result = await hasEmberFocusRing(page as P);
    await page.close();
    return result;
  }
  test('2px ember outline is a ring', async () => {
    expect(await ring('outline: 2px solid #E07B39')).toBe(true);
  });
  test('ember box-shadow without outline is a ring', async () => {
    expect(await ring('outline: none; box-shadow: 0 0 0 2px #E07B39')).toBe(true);
  });
  test('browser default outline is not a ring', async () => {
    expect(await ring('')).toBe(false);
  });
  test('1px ember outline is not a ring', async () => {
    expect(await ring('outline: 1px solid #E07B39')).toBe(false);
  });
});

describe('inVisualOrder', () => {
  const e = (x: number, y: number) => ({
    tag: 'a',
    testid: '',
    text: '',
    href: '',
    box: { x, y, width: 20, height: 20 },
    ring: true
  });
  test('rows left to right then down is in order', () => {
    expect(inVisualOrder([e(0, 0), e(10, 0), e(50, 0), e(0, 40)] as P)).toBeNull();
    expect(inVisualOrder([e(10, 0), e(50, 0), e(0, 40)] as P)).toBeNull();
  });
  test('going up returns the pair', () => {
    const a = e(0, 40);
    const b = e(0, 0);
    const pair = inVisualOrder([a, b] as P);
    expect(pair).not.toBeNull();
    expect(JSON.stringify(pair)).toBe(JSON.stringify([a, b]));
  });
  test('same row going left returns the pair', () => {
    const a = e(50, 0);
    const b = e(10, 0);
    expect(JSON.stringify(inVisualOrder([a, b] as P))).toBe(JSON.stringify([a, b]));
  });
  test('6 px up is within the 8 px tolerance', () => {
    expect(inVisualOrder([e(0, 40), e(100, 34)] as P)).toBeNull();
  });
});

describe('longMotions', () => {
  const kf = '<style>@keyframes spin{from{transform:rotate(0)}to{transform:rotate(360deg)}}</style>';
  test('returns a transition and an animation', async () => {
    const page = await openHtml(
      browser,
      doc(
        '<main><div data-testid="t" style="transition: opacity 200ms">x</div>' +
          '<div data-testid="s" style="animation: spin 1s infinite">y</div></main>',
        kf
      )
    );
    const motions = await longMotions(page as P);
    const t = motions.find((m: { testid: string }) => m.testid === 't');
    const s = motions.find((m: { testid: string }) => m.testid === 's');
    expect(t?.kind).toBe('transition');
    expect(t?.tag.toLowerCase()).toBe('div');
    expect(t?.duration).toBeGreaterThan(0);
    expect(s?.kind).toBe('animation');
    expect(s?.duration).toBeGreaterThan(0);
    await page.close();
  });
  test('returns [] with zero duration and no animation', async () => {
    const page = await openHtml(
      browser,
      doc(
        '<main><div data-testid="t" style="transition: opacity 200ms; transition-duration: 0s">x</div>' +
          '<div data-testid="s" style="animation: none">y</div></main>',
        kf
      )
    );
    expect(await longMotions(page as P)).toEqual([]);
    await page.close();
  });
});

describe('tests/support independence', () => {
  test('no file under tests/support imports tests/acceptance', () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const p = join(d, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    for (const f of walk(join(root, 'tests/support')).filter((f) => /\.(ts|js)$/.test(f))) {
      const src = readFileSync(f, 'utf8');
      expect(src.split('\n').filter((l) => /import|require|from/.test(l) && /acceptance/.test(l))).toEqual([]);
    }
  });
});
