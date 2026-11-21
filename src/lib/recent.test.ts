import { beforeEach, expect, test } from 'bun:test';
import { addRecent, getRecent } from './recent';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
  });
});

test('most recent first, no duplicates, at most 8', () => {
  for (let i = 1; i <= 9; i++) addRecent(`I${i}`);
  expect(getRecent()).toEqual(['I9', 'I8', 'I7', 'I6', 'I5', 'I4', 'I3', 'I2']);
  addRecent('I5');
  expect(getRecent()).toEqual(['I5', 'I9', 'I8', 'I7', 'I6', 'I4', 'I3', 'I2']);
});

test('corrupt storage reads as empty', () => {
  store.set('ac.recentItems', '{nope');
  expect(getRecent()).toEqual([]);
});
