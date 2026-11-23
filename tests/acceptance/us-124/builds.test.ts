import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { startBrowser } from '../support/browser.ts';
import {
  emptyStateShown,
  newBuildButton,
  openBuildsWithStorage,
  savedBuildsModule,
  savedItems,
  savedItemsNow,
  useFakeStorage,
} from '../support/builds-list.ts';

describe('GET /<lang>/builds', () => {
  test('GET /en/builds answers 200 with a "New build" button to /en/builds/new', async () => {
    const b = await newBuildButton('en');
    expect(b.status).toBe(200);
    expect(b.text).toContain('New build');
    expect(b.href).toBe('/en/builds/new');
  });
  test('GET /fr/builds reads "Nouveau build" and links to /fr/builds/new', async () => {
    const b = await newBuildButton('fr');
    expect(b.status).toBe(200);
    expect(b.text).toContain('Nouveau build');
    expect(b.href).toBe('/fr/builds/new');
  });
});

describe('saved builds storage', () => {
  let store: ReturnType<typeof useFakeStorage>;
  beforeEach(() => {
    store = useFakeStorage();
  });

  test('25 distinct slugs keep the newest 20, newest first', async () => {
    const { addSavedBuild, getSavedBuilds } = await savedBuildsModule();
    for (let i = 1; i <= 25; i++) addSavedBuild({ slug: `slug${i}`, name: `Build ${i}` });
    const list = getSavedBuilds();
    expect(list).toHaveLength(20);
    expect(list[0]).toEqual({ slug: 'slug25', name: 'Build 25' });
    expect(list[19].slug).toBe('slug6');
    expect(JSON.parse(store.raw() as string)).toHaveLength(20);
  });

  test('adding an existing slug moves it to the front once', async () => {
    const { addSavedBuild, getSavedBuilds } = await savedBuildsModule();
    addSavedBuild({ slug: 'a', name: 'A' });
    addSavedBuild({ slug: 'b', name: 'B' });
    addSavedBuild({ slug: 'c', name: 'C' });
    addSavedBuild({ slug: 'a', name: 'A' });
    const slugs = getSavedBuilds().map((s) => s.slug);
    expect(slugs).toEqual(['a', 'c', 'b']);
  });

  test('invalid storage content gives []', async () => {
    const { getSavedBuilds } = await savedBuildsModule();
    useFakeStorage({ 'ac.savedBuilds': 'not json' });
    expect(getSavedBuilds()).toEqual([]);
  });

  test('missing storage gives []', async () => {
    const { getSavedBuilds } = await savedBuildsModule();
    expect(getSavedBuilds()).toEqual([]);
  });
});

describe('saved builds list (browser)', () => {
  let browser: Awaited<ReturnType<typeof startBrowser>>;
  beforeAll(async () => {
    browser = await startBrowser();
  });
  afterAll(async () => {
    await browser.close();
  }, 60_000);

  test('two saved builds are listed in order with links to their pages', async () => {
    const v = await browser.visitor();
    try {
      await openBuildsWithStorage(
        v,
        'en',
        '[{"slug":"Abcd1234","name":"Duelist"},{"slug":"Wxyz5678","name":"Tank"}]',
      );
      const items = await savedItems(v);
      expect(items.map((i) => i.text)).toEqual(['Duelist', 'Tank']);
      expect(items.map((i) => i.href)).toEqual(['/en/builds/Abcd1234', '/en/builds/Wxyz5678']);
    } finally {
      await v.close();
    }
  });

  test('empty storage shows the empty state and no saved item', async () => {
    const v = await browser.visitor();
    try {
      await openBuildsWithStorage(v, 'en', null);
      expect(await emptyStateShown(v)).toBe(true);
      expect(await savedItemsNow(v)).toEqual([]);
    } finally {
      await v.close();
    }
  });
});
