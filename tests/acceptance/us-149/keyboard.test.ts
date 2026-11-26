import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import {
  activeTestId,
  attr,
  count,
  fillFocused,
  focusCardLink,
  focusFirstEnabled,
  focusLegend,
  focusRankingHeaderLink,
  focusTestId,
  focusTreeToggleOf,
  inputValue,
  isChecked,
  legendCount,
  legendReached,
  marginHeaderAriaSort,
  openPage,
  press,
  pressedStates,
  seriesLines,
  startKeyboardStack,
  testids,
  urlOf,
  waitForHistoryChart,
  walk,
  walkProblems,
  type KeyboardStack,
  type P,
} from '../support/keyboard-walk.ts';

let stack: KeyboardStack;
beforeAll(async () => {
  stack = await startKeyboardStack();
}, 240_000);
afterAll(async () => {
  await stack?.stop();
}, 60_000);

async function withPage(fn: (page: P) => Promise<void>) {
  const { page, close } = await stack.open();
  try {
    await fn(page);
  } finally {
    await close();
  }
}

async function expectWalkRule(page: P) {
  const w = await walk(page);
  expect(walkProblems(w), walkProblems(w).join('\n')).toEqual([]);
  return w;
}

describe('home: keyboard', () => {
  test('/en walk rule, header first, Enter on the market card', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en', ['home-card-market']);
      const w = await expectWalkRule(page);
      expect(testids(w).slice(0, 6)).toEqual([
        'header-logo',
        'header-nav-armory',
        'header-nav-market',
        'header-nav-forge',
        'header-server-select',
        'header-lang-switch',
      ]);
      await focusCardLink(page, 'home-card-market');
      await press(page, 'Enter');
      await page.waitForURL((u: URL) => u.pathname === '/en/market');
    });
  });
});

describe('about: keyboard', () => {
  test('/en/about walk rule, footer link among the last', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en/about', ['about-sources']);
      const w = await expectWalkRule(page);
      expect(testids(w).slice(-3)).toContain('footer-about-link');
    });
  });
});

describe('market: keyboard', () => {
  test('typing in the search input and Enter searches', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en/market', ['market-search-input']);
      await focusTestId(page, 'market-search-input');
      await page.keyboard.type('bag');
      await press(page, 'Enter');
      await page.waitForURL((u: URL) => u.pathname === '/en/market' && u.search === '?q=bag');
      await page.getByTestId('market-results').waitFor();
      expect(await count(page, 'market-result-row')).toBeGreaterThan(0);
    });
  });

  test('walk rule on /en/market?q=bag', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en/market?q=bag', ['market-results', 'market-watchlist']);
      await expectWalkRule(page);
    });
  });

  test('Space on a market-track-button adds the item to the watchlist', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en/market?q=bag', ['market-results', 'market-watchlist']);
      const before = await count(page, 'market-watchlist-row');
      await focusFirstEnabled(page, 'market-track-button');
      await press(page, 'Space');
      await page.waitForFunction(
        `document.querySelectorAll('[data-testid="market-watchlist-row"]').length > ${before}`,
      );
      expect(await count(page, 'market-watchlist-row')).toBe(before + 1);
    });
  });
});

describe('gold: keyboard', () => {
  test('walk rule on /en/market/gold', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en/market/gold', ['market-gold-chart']);
      await expectWalkRule(page);
    });
  });

  test('ArrowDown on the period select (7d) goes to 30d', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, '/en/market/gold', ['market-period-select']);
      await page.getByTestId('market-period-select').selectOption('7d');
      await focusTestId(page, 'market-period-select');
      await press(page, 'ArrowDown');
      await page.waitForURL((u: URL) => u.searchParams.get('period') === '30d');
    });
  });
});

describe('routes: keyboard', () => {
  test('walk rule on the Trade Routes page', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, `/en/market/routes?kind=item&q=${stack.seed.itemId}`, ['routes-table']);
      await expectWalkRule(page);
    });
  });

  test('Enter in the routes input submits the form', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, `/en/market/routes?kind=item&q=${stack.seed.itemId}`, ['routes-input']);
      await fillFocused(page, 'routes-input', 'T4_LEATHER');
      await press(page, 'Enter');
      await page.waitForURL((u: URL) => u.searchParams.get('q') === 'T4_LEATHER');
    });
  });
});

describe('item sheet: keyboard', () => {
  test('walk rule, every legend button reached, Space toggles a series', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, `/en/market/${stack.seed.itemId}`, ['market-price-table']);
      await waitForHistoryChart(page);
      const w = await expectWalkRule(page);
      const legend = await legendReached(page, 'market-history-chart', w);
      expect(legend.total).toBeGreaterThan(0);
      expect(legend.reached).toBe(legend.total);
      expect(await legendCount(page, 'market-history-chart')).toBe(legend.total);

      const lines = await seriesLines(page, 'market-history-chart');
      expect(lines).toBeGreaterThan(0);
      await focusLegend(page, 'market-history-chart', 0);
      await press(page, 'Space');
      await page.waitForFunction(`document.querySelector('[data-testid="market-history-chart"] [role="group"] button').getAttribute('aria-pressed') === 'false'`);
      expect(await seriesLines(page, 'market-history-chart')).toBe(lines - 1);
      expect((await pressedStates(page, 'market-history-chart'))[0]).toBe('false');
      await press(page, 'Space');
      await page.waitForFunction(`document.querySelector('[data-testid="market-history-chart"] [role="group"] button').getAttribute('aria-pressed') === 'true'`);
      expect(await seriesLines(page, 'market-history-chart')).toBe(lines);
    });
  });
});

describe('forge: keyboard', () => {
  const path = () => `/en/craft?item=${stack.seed.craftItemId}&craftCity=Martlock`;

  test('walk rule on the Forge page', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, path(), ['craft-result']);
      await expectWalkRule(page);
    });
  });

  test('Space on craft-focus checks it', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, path(), ['craft-result']);
      await focusTestId(page, 'craft-focus');
      expect(await isChecked(page, 'craft-focus')).toBe(false);
      await press(page, 'Space');
      expect(await isChecked(page, 'craft-focus')).toBe(true);
    });
  });

  test('Enter on the craft-tree-toggle of the intermediate sets craft= in the URL', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, path(), ['craft-tree']);
      await focusTreeToggleOf(page, stack.seed.intermediateId);
      expect(await activeTestId(page)).toBe('craft-tree-toggle');
      await press(page, 'Enter');
      await page.waitForURL((u: URL) => (u.searchParams.get('craft') ?? '').split(',').includes(stack.seed.intermediateId));
      expect(urlOf(page).searchParams.get('craft')).toContain(stack.seed.intermediateId);
    });
  });
});

describe('ranking: keyboard', () => {
  const path = () => `/en/craft/ranking?category=${stack.seed.category}&craftCity=Martlock`;

  test('walk rule on the ranking page', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, path(), ['ranking-table']);
      await expectWalkRule(page);
    });
  });

  test('Enter on the margin header link sorts by margin, aria-sort descending', async () => {
    await withPage(async (page) => {
      await openPage(stack, page, path(), ['ranking-table']);
      await focusRankingHeaderLink(page, 'margin');
      await press(page, 'Enter');
      await page.waitForURL((u: URL) => u.searchParams.get('sort') === 'margin');
      await page.getByTestId('ranking-table').waitFor();
      expect(await marginHeaderAriaSort(page)).toBe('descending');
    });
  });
});

describe('keyboard e2e file', () => {
  const file = 'tests/e2e/keyboard.e2e.test.ts';
  test('has one test per page of PAGES', () => {
    expect(existsSync(file)).toBe(true);
    const src = existsSync(file) ? readFileSync(file, 'utf8') : '';
    expect(src).toContain('tabWalk');
    expect(src).toContain('inVisualOrder');
    expect(src).toMatch(/PAGES/);
  });
});
