import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  audit,
  describeViolations,
  fetchHtml,
  htmlLang,
  openForAudit,
  pageNamed,
  readA11yE2e,
  startAuditStack,
  titleOf,
  type AuditStack,
  type Lang,
} from '../support/a11y-audit.ts';

let stack: AuditStack;
beforeAll(async () => {
  stack = await startAuditStack();
}, 240_000);
afterAll(async () => {
  await stack?.stop();
}, 60_000);

const LANGS: Lang[] = ['en', 'fr'];

async function expectNoViolations(lang: Lang, path: string, waitFor: string[]) {
  const { page, close } = await stack.openPage(lang);
  try {
    await openForAudit(stack, page, lang, path, waitFor);
    const violations = await audit(page);
    expect(violations, describeViolations(violations)).toEqual([]);
  } finally {
    await close();
  }
}

describe('shell pages: home and about have no axe violation', () => {
  for (const lang of LANGS) {
    for (const name of ['home', 'about']) {
      test(`${name} in ${lang}`, async () => {
        const p = pageNamed(stack, name);
        await expectNoViolations(lang, p.path, [p.testid]);
      });
    }
  }
});

describe('market search with results and watchlist has no axe violation', () => {
  for (const lang of LANGS) {
    test(`/${lang}/market?q=bag`, async () => {
      await expectNoViolations(lang, '/market?q=bag', ['market-results', 'market-watchlist']);
    });
  }
});

describe('gold page with its chart has no axe violation', () => {
  for (const lang of LANGS) {
    test(`/${lang}/market/gold`, async () => {
      await expectNoViolations(lang, '/market/gold', ['market-gold-chart']);
    });
  }
});

describe('Trade Routes table has no axe violation', () => {
  for (const lang of LANGS) {
    test(`/${lang}/market/routes?kind=item&q=T4_BAG`, async () => {
      await expectNoViolations(lang, '/market/routes?kind=item&q=T4_BAG', ['routes-table']);
    });
  }
});

describe('item sheet with its loaded history chart has no axe violation', () => {
  for (const lang of LANGS) {
    test(`/${lang}/market/T4_BAG`, async () => {
      await expectNoViolations(lang, '/market/T4_BAG', ['market-price-table']);
    });
  }
});

test('the market empty state has no axe violation', async () => {
  await expectNoViolations('en', '/market?q=zzzz', ['market-empty']);
});

describe('document language and title', () => {
  for (const lang of LANGS) {
    test(`/${lang}/market: <html lang="${lang}"> and a non-empty <title>`, async () => {
      const html = await fetchHtml(stack.baseUrl, `/${lang}/market`);
      expect(htmlLang(html)).toBe(lang);
      expect(titleOf(html)).not.toBe('');
    });
  }
});

describe('tests/e2e/a11y.e2e.test.ts', () => {
  const src = readA11yE2e();
  test('exists and audits with runAxe', () => {
    expect(src).not.toBe('');
    expect(src).toContain('runAxe');
    expect(src).toContain('formatViolations');
    expect(src).toMatch(/toEqual\(\s*\[\s*\]/);
  });
  test('uses the shared harness at 1280×800 in en-US and fr-FR', () => {
    for (const word of ['startTestDb', 'seedE2e', 'startApp', 'launchBrowser', 'PAGES', 'en-US', 'fr-FR', '1280', '800']) {
      expect(src).toContain(word);
    }
  });
  test('covers the six pages in en and fr', () => {
    for (const word of ['home', 'about', 'market', 'gold', 'routes', 'item']) expect(src).toContain(word);
    expect(src).toContain('zzzz');
    expect(src).toMatch(/\ben\b/);
    expect(src).toMatch(/\bfr\b/);
  });
  test('silences nothing', () => {
    expect(src).not.toMatch(/disableRules|rules:\s*\{|\.filter\(/);
  });
});
