// #5 criteria: contrast, tokens, app.css, fonts, make test.
import { describe, expect, test } from 'bun:test';
import { packageJson, cleanCheckout } from '../support/repo.ts';
import {
  appCss,
  contrastPairs,
  contrastRatio,
  repoFilesWithExtension,
  resolveColor,
  themeColors,
  unitTestsIn,
  tokenColors,
} from '../support/ui.ts';

describe('contrastRatio', () => {
  test('given contrastRatio(parchment, ink), it returns a value >= 4.5', async () => {
    expect(await contrastRatio('#E9DDC1', '#14110F')).toBeGreaterThanOrEqual(4.5);
  });
  test('given black on white, it returns 21 (±0.01)', async () => {
    expect(Math.abs((await contrastRatio('#000000', '#FFFFFF')) - 21)).toBeLessThanOrEqual(0.01);
  });
  test('given white on white, it returns 1', async () => {
    expect(await contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });
});

describe('contrast-pairs', () => {
  test('every pair reaches 4.5, or 3 when marked large', async () => {
    const colors = await tokenColors();
    const pairs = await contrastPairs();
    expect(pairs.length).toBeGreaterThan(0);
    for (const p of pairs) {
      const ratio = await contrastRatio(resolveColor(p.fg, colors), resolveColor(p.bg, colors));
      expect(ratio).toBeGreaterThanOrEqual(p.large ? 3 : 4.5);
    }
  });
  test('the pairs the UI uses are listed', async () => {
    const pairs = (await contrastPairs()).map((p) => `${p.fg}/${p.bg}`);
    const colors = await tokenColors();
    const names = (v: string) => Object.keys(colors).find((k) => colors[k].toLowerCase() === v.toLowerCase()) ?? v;
    const listed = (await contrastPairs()).map((p) => `${names(p.fg)}/${names(p.bg)}`);
    expect(pairs.length).toBeGreaterThan(0);
    for (const want of [
      'parchment/ink',
      'parchment/iron',
      'gold/ink',
      'gold/iron',
      'mist/ink',
      'mist/iron',
      'emerald/iron',
      'crimson/iron',
      'ink/gold',
    ]) {
      expect(listed).toContain(want);
    }
  });
});

describe('tokens.ts', () => {
  test('colors has exactly the 8 tokens with the documented values', async () => {
    const colors = await tokenColors();
    const lower = Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, v.toLowerCase()]));
    expect(lower).toEqual({
      ink: '#14110f',
      iron: '#25232a',
      parchment: '#e9ddc1',
      gold: '#d4a73a',
      ember: '#e07b39',
      emerald: '#3fa77a',
      crimson: '#e5645f',
      mist: '#8fa6bf',
    });
  });
});

describe('app.css', () => {
  test('it declares --color-<token> with the same hex value for every token', async () => {
    const colors = await tokenColors();
    const theme = themeColors();
    expect(Object.keys(colors).length).toBe(8);
    for (const [token, hex] of Object.entries(colors)) {
      expect(theme[token]?.toLowerCase()).toBe(hex.toLowerCase());
    }
  });
  test('it contains no prefers-color-scheme: light rule', () => {
    expect(appCss()).not.toMatch(/prefers-color-scheme\s*:\s*light/i);
  });
});

describe('fonts', () => {
  test('package.json depends on @fontsource/cinzel and @fontsource-variable/inter', () => {
    const pkg = packageJson();
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(deps)).toContain('@fontsource/cinzel');
    expect(Object.keys(deps)).toContain('@fontsource-variable/inter');
  });
  test('the repository contains no .woff, .woff2 or .ttf file outside node_modules', () => {
    expect(repoFilesWithExtension(['.woff', '.woff2', '.ttf'])).toEqual([]);
  });
});

describe('make test', () => {
  test(
    'given a clean checkout, make test exits 0, including the contrast and token unit tests',
    async () => {
      const checkout = cleanCheckout();
      try {
        const result = await checkout.make('test');
        expect(result.code).toBe(0);
        // the unit tests the story asks for live next to the code (src/lib/ui) and run with `make unit`
        const tests = unitTestsIn(checkout.dir, 'src/lib/ui');
        expect(tests.some((t) => /contrast/i.test(t))).toBe(true);
        expect(tests.some((t) => /app\.css/.test(t))).toBe(true);
      } finally {
        checkout.dispose();
      }
    },
    900_000,
  );
});
