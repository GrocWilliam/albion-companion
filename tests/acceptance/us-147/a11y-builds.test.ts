// #147: axe on the Armory pages in EN and FR, on a seedE2e app. No filtering of violations.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import {
  audit,
  formatViolations,
  seededSaved,
  startArmory,
  stopArmory,
  type Armory,
} from '../support/a11y-builds.ts';

let a: Armory | undefined;
beforeAll(async () => {
  a = await startArmory();
}, 300_000);
afterAll(async () => {
  await stopArmory(a ?? {});
}, 60_000);

const clean = async (path: string, testid: string, saved?: { slug: string; name: string }[]) => {
  const v = await audit(a!, path, testid, saved);
  expect(formatViolations(v)).toBe('');
};

describe('builds list', () => {
  for (const lang of ['en', 'fr']) {
    test(`given an empty localStorage, when axe runs on /${lang}/builds, then no violation`, async () => {
      await clean(`/${lang}/builds`, 'builds-saved-empty');
    });
    test(`given the two seeded builds stored, when axe runs on /${lang}/builds, then no violation`, async () => {
      await clean(`/${lang}/builds`, 'builds-saved-item', seededSaved(a!.seed));
    });
  }
});

describe('editor', () => {
  for (const [path, id] of [
    ['/en/builds/new', 'build-slot-mainhand'],
    ['/fr/builds/new', 'build-slot-mainhand'],
    ['/en/builds/new?pick=mainhand&pq=sword', 'build-search-result'],
  ] as const) {
    test(`given the app, when axe runs on ${path}, then no violation`, async () => {
      await clean(path, id);
    });
  }
});

describe('saved build', () => {
  test('given a saved build, when axe runs on /en/builds/<alpha>, then no violation', async () => {
    await clean(`/en/builds/${a!.seed.buildSlugs[0]}`, 'build-ip');
  });
  test('given a saved build, when axe runs on /fr/builds/<beta>, then no violation', async () => {
    await clean(`/fr/builds/${a!.seed.buildSlugs[1]}`, 'build-cost-partial');
  });
});

describe('compare', () => {
  for (const lang of ['en', 'fr']) {
    test(`given two builds, when axe runs on /${lang}/builds/compare, then no violation`, async () => {
      const [x, y] = a!.seed.buildSlugs;
      await clean(`/${lang}/builds/compare?ids=${x},${y}`, 'compare-column');
    });
  }
  test('given one build, when axe runs on the compare error, then no violation', async () => {
    await clean(`/en/builds/compare?ids=${a!.seed.buildSlugs[0]}`, 'compare-error');
  });
});

describe('tests/e2e/a11y.e2e.test.ts', () => {
  const file = new URL('../../e2e/a11y.e2e.test.ts', import.meta.url);
  test('given the file, when read, then it audits the builds pages in en and fr with the shared setup', async () => {
    expect(existsSync(file)).toBe(true);
    const src = await Bun.file(file).text();
    for (const w of ['seedE2e', 'startApp', 'runAxe', 'formatViolations', '1280', '800']) expect(src).toContain(w);
    expect(src).toMatch(/\[\s*'en'\s*,\s*'fr'\s*\]|\['fr',\s*'en'\]/);
    // Builds pages: through PAGES(seed) (which lists all four) or by explicit path.
    const viaPages = /PAGES\(/.test(src);
    if (!viaPages) {
      for (const p of ['/builds', '/builds/new', 'builds/compare']) expect(src).toContain(p);
      expect(src).toMatch(/buildSlugs/);
    }
    // No silencing.
    expect(src).not.toMatch(/disableRules|\.disableRules|rules:\s*\{/);
    expect(src).not.toMatch(/violations\s*\.filter|\.filter\(\s*\(?v/);
  });
});
