import { describe, expect, test } from 'bun:test';
import { editorHref, withCity, withItem, withPick, withQuality, type EditorState } from './buildEditorUrl';

const base: EditorState = {
  name: '',
  slots: { offhand: { itemId: 'T4_OFF_SHIELD', quality: 1 } },
  city: 'Caerleon',
  pick: 'mainhand',
  pq: 'cl',
  ptier: 4,
  pench: 0,
};

describe('editorHref', () => {
  test('empty state', () => expect(editorHref('en', { ...base, slots: {}, pick: null })).toBe('/en/builds/new'));
  test('stable order, default city omitted, search kept', () =>
    expect(editorHref('fr', { ...base, name: 'A b' })).toBe(
      '/fr/builds/new?name=A%20b&offhand=T4_OFF_SHIELD:1&pick=mainhand&pq=cl&ptier=4&pench=0',
    ));
  test('city and enchanted ids', () =>
    expect(
      editorHref(
        'en',
        withCity({ ...base, pick: null, slots: { head: { itemId: 'T5_X@2', quality: 3 } } }, 'Martlock'),
      ),
    ).toBe('/en/builds/new?head=T5_X@2:3&city=Martlock'));
});

describe('state changes', () => {
  test('withItem fills the slot at quality 1 and closes the search', () => {
    expect(editorHref('en', withItem(base, 'mainhand', 'T4_MAIN_SWORD', false))).toBe(
      '/en/builds/new?mainhand=T4_MAIN_SWORD:1&offhand=T4_OFF_SHIELD:1',
    );
  });
  test('a two-handed main hand drops the off hand', () => {
    expect(editorHref('en', withItem(base, 'mainhand', 'T4_2H_CLAYMORE', true))).toBe(
      '/en/builds/new?mainhand=T4_2H_CLAYMORE:1',
    );
  });
  test('withPick resets the filters, withQuality changes a filled slot only', () => {
    expect(withPick(base, 'head')).toMatchObject({ pick: 'head', pq: '', ptier: null, pench: null });
    expect(withQuality(base, 'offhand', 5).slots.offhand).toEqual({ itemId: 'T4_OFF_SHIELD', quality: 5 });
    expect(withQuality(base, 'head', 5)).toBe(base);
  });
});

describe('withPick(state, null)', () => {
  test('closes the search and resets its filters', () => {
    const open = { ...base, pick: 'head' as const, pq: 'cap', ptier: 4, pench: 1 };
    expect(withPick(open, null)).toEqual({ ...open, pick: null, pq: '', ptier: null, pench: null });
    expect(editorHref('en', withPick(open, null))).not.toMatch(/pick=|pq=|ptier=|pench=/);
  });
});
