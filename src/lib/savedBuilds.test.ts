import { beforeEach, describe, expect, test } from 'bun:test';
import { addSavedBuild, getSavedBuilds } from './savedBuilds';

const store = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};

beforeEach(() => store.clear());

describe('savedBuilds', () => {
  test('keeps 20, newest first', () => {
    for (let i = 0; i < 25; i++) addSavedBuild({ slug: `s${i}`, name: `n${i}` });
    const list = getSavedBuilds();
    expect(list).toHaveLength(20);
    expect(list[0].slug).toBe('s24');
  });
  test('existing slug moves to front once', () => {
    addSavedBuild({ slug: 'a', name: 'A' });
    addSavedBuild({ slug: 'b', name: 'B' });
    addSavedBuild({ slug: 'a', name: 'A2' });
    expect(getSavedBuilds()).toEqual([
      { slug: 'a', name: 'A2' },
      { slug: 'b', name: 'B' },
    ]);
  });
  test('invalid storage gives []', () => {
    store.set('ac.savedBuilds', 'not json');
    expect(getSavedBuilds()).toEqual([]);
  });
});
