// #148: Escape closes the slot search, withPick(state, null), and the keyboard walk of the Armory pages.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { editorHref, withPick, type EditorState } from '../../../src/lib/buildEditorUrl.ts';
import {
  focusInSearchField,
  focusSaveButton,
  focusSearchField,
  focusTestId,
  focusedTestId,
  openPage,
  press,
  reached,
  searchShown,
  seededSaved,
  startKb,
  stopKb,
  tabToFirstResult,
  typeText,
  waitPath,
  waitResults,
  waitSearchGone,
  waitSearchShown,
  walk,
  where,
  withoutRing,
  type Kb,
  type P,
} from '../support/keyboard-builds.ts';

describe('withPick(state, null)', () => {
  const state: EditorState = {
    name: 'x',
    slots: { mainhand: { itemId: 'T5_MAIN_SWORD', quality: 1 } },
    city: 'Lymhurst',
    pick: 'head',
    pq: 'cap',
    ptier: 4,
    pench: 1,
  };
  test('given a state with a search open, when withPick(state, null), then the search fields are reset', () => {
    expect(withPick(state, null)).toEqual({ ...state, pick: null, pq: '', ptier: null, pench: null });
    expect(withPick(state, null).slots).toEqual(state.slots);
  });
  test('given the closed state, when editorHref, then no pick, pq, ptier or pench', () => {
    const href = editorHref('en', withPick(state, null));
    for (const k of ['pick=', 'pq=', 'ptier=', 'pench=']) expect(href).not.toContain(k);
    expect(href).toContain('mainhand=T5_MAIN_SWORD:1');
  });
  test('given a slot, when withPick(state, slot), then unchanged behavior', () => {
    expect(withPick(state, 'bag')).toEqual({ ...state, pick: 'bag', pq: '', ptier: null, pench: null });
  });
});

let k: Kb | undefined;
beforeAll(async () => {
  k = await startKb();
}, 300_000);
afterAll(async () => {
  await stopKb(k ?? {});
}, 60_000);

const checkWalk = async (page: P) => {
  const w = await walk(page);
  expect(w.entries.length).toBe(w.expected);
  expect(w.order).toBeNull();
  expect(withoutRing(w)).toEqual([]);
  return w;
};

describe('Escape closes the slot search', () => {
  test('given the focus in the search field, when Escape, then URL without pick/pq, search gone, focus on build-slot-head', async () => {
    const { page, close } = await openPage(k!, '/en/builds/new?mainhand=T5_MAIN_SWORD:1&pick=head&pq=a', 'build-slot-search');
    try {
      await focusSearchField(page);
      await press(page, 'Escape');
      await waitSearchGone(page);
      expect(where(page)).toBe('/en/builds/new?mainhand=T5_MAIN_SWORD:1');
      await page.getByTestId('build-slot-head').waitFor();
      expect(await focusedTestId(page)).toBe('build-slot-head');
    } finally {
      await close();
    }
  });

  test('given the focus on a result, when Escape, then the search closes and focus is on build-slot-mainhand', async () => {
    const { page, close } = await openPage(k!, '/en/builds/new?pick=mainhand&pq=sword', 'build-search-result');
    try {
      await focusTestId(page, 'build-search-result');
      await press(page, 'Escape');
      await waitSearchGone(page);
      expect(where(page)).toBe('/en/builds/new');
      expect(await focusedTestId(page)).toBe('build-slot-mainhand');
    } finally {
      await close();
    }
  });
});

describe('opening and filling a slot by keyboard', () => {
  test('given build-slot-mainhand focused, when Enter, type sword, Enter, Tab to a result, Enter, then the slot is filled', async () => {
    const { page, close } = await openPage(k!, '/en/builds/new', 'build-slot-mainhand');
    try {
      await focusTestId(page, 'build-slot-mainhand');
      await press(page, 'Enter');
      await waitPath(page, (p) => p.includes('pick=mainhand'));
      await waitSearchShown(page);
      await page.waitForFunction(
        () => document.activeElement?.getAttribute('name') === 'pq',
      );
      expect(await focusInSearchField(page)).toBe(true);
      await typeText(page, 'sword');
      await press(page, 'Enter');
      await waitResults(page);
      expect(await tabToFirstResult(page)).toBe(true);
      await press(page, 'Enter');
      await waitSearchGone(page);
      const p = where(page);
      expect(p).toMatch(/[?&]mainhand=[A-Z0-9_@]+:\d/);
      expect(p).not.toContain('pick=');
      expect(await searchShown(page)).toBe(false);
    } finally {
      await close();
    }
  });
});

describe('save by keyboard', () => {
  test('given a named build and build-save focused (the name is required by the API), when Space, then the browser lands on /en/builds/<slug>?saved=1', async () => {
    const { page, close } = await openPage(k!, '/en/builds/new?name=Keyboard%20build&mainhand=T5_MAIN_SWORD:1', 'build-save');
    try {
      await focusSaveButton(page);
      await press(page, 'Space');
      await waitPath(page, (p) => /^\/en\/builds\/[^/?]+\?saved=1$/.test(p));
      expect(where(page)).toMatch(/^\/en\/builds\/(?!new\b)[^/?]+\?saved=1$/);
    } finally {
      await close();
    }
  });
});

describe('keyboard walk', () => {
  test('given /en/builds with the two seeded builds, when walked, then the rule holds and Enter opens the first', async () => {
    const { page, close } = await openPage(k!, '/en/builds', 'builds-saved-item', seededSaved(k!.seed));
    try {
      const w = await checkWalk(page);
      expect(reached(w, 'builds-saved-item')).toBe(true);
      const first = await page.getByTestId('builds-saved-item').first().getAttribute('href');
      await focusTestId(page, 'builds-saved-item');
      await press(page, 'Enter');
      await waitPath(page, (p) => p === first);
      expect(where(page)).toMatch(/^\/en\/builds\/[^/?]+$/);
    } finally {
      await close();
    }
  });

  test('given the editor with two items, when walked, then the rule holds and every slot and quality select is reached', async () => {
    const { page, close } = await openPage(
      k!,
      '/en/builds/new?mainhand=T5_MAIN_SWORD:1&bag=T4_BAG:1',
      'build-slot-mainhand',
    );
    try {
      const w = await checkWalk(page);
      for (const s of ['mainhand', 'offhand', 'head', 'armor', 'shoes', 'cape', 'bag', 'mount', 'food', 'potion'])
        expect(reached(w, `build-slot-${s}`)).toBe(true);
      expect(reached(w, 'build-quality-select')).toBe(true);
    } finally {
      await close();
    }
  });

  test('given a saved build, when walked, then the rule holds, edit link and city select are reached, ArrowDown changes the city', async () => {
    const { page, close } = await openPage(k!, `/en/builds/${k!.seed.buildSlugs[0]}`, 'build-city-select');
    try {
      const w = await checkWalk(page);
      expect(reached(w, 'build-edit-link')).toBe(true);
      expect(reached(w, 'build-city-select')).toBe(true);
      await focusTestId(page, 'build-city-select');
      await press(page, 'ArrowDown');
      await waitPath(page, (p) => /[?&]city=/.test(p));
      expect(where(page)).toMatch(/[?&]city=/);
    } finally {
      await close();
    }
  });

  test('given two builds, when /en/builds/compare walked, then the rule holds', async () => {
    const [a, b] = k!.seed.buildSlugs;
    const { page, close } = await openPage(k!, `/en/builds/compare?ids=${a},${b}`, 'compare-column');
    try {
      await checkWalk(page);
    } finally {
      await close();
    }
  });
});

describe('tests/e2e/keyboard.e2e.test.ts', () => {
  const file = new URL('../../e2e/keyboard.e2e.test.ts', import.meta.url);
  test('given the file, when read, then one test per Armory page', () => {
    expect(existsSync(file)).toBe(true);
    const src = readFileSync(file, 'utf8');
    for (const w of ['seedE2e', 'tabWalk', 'inVisualOrder', '1280', '800']) expect(src).toContain(w);
    for (const p of ['/builds', '/builds/new', 'builds/compare']) expect(src).toContain(p);
    expect(src).toMatch(/buildSlugs/);
    expect((src.match(/^\s*test\(/gm) ?? []).length).toBeGreaterThanOrEqual(4);
  });
});
