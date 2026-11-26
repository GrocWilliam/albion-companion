import { describe, expect, test } from 'bun:test';
import { dropInvalidSlots, parseEditorQuery } from './query';

const q = (s: string) => parseEditorQuery(new URLSearchParams(s));

describe('parseEditorQuery', () => {
  test('empty query: defaults', () => {
    expect(q('')).toEqual({ name: '', slots: {}, city: 'Caerleon', pick: null, pq: '', ptier: null, pench: null });
  });
  test('slots with and without quality', () => {
    expect(q('mainhand=T4_MAIN_SWORD:2&head=T5_HEAD_X@1').slots).toEqual({
      mainhand: { itemId: 'T4_MAIN_SWORD', quality: 2 },
      head: { itemId: 'T5_HEAD_X@1', quality: 1 },
    });
  });
  test('an invalid quality falls back to 1, an invalid id drops the slot', () => {
    expect(q('mainhand=T4_MAIN_SWORD:9&head=bad%20id:1&armor=:2&bag=T4_BAG:x').slots).toEqual({
      mainhand: { itemId: 'T4_MAIN_SWORD', quality: 1 },
      bag: { itemId: 'T4_BAG', quality: 1 },
    });
  });
  test('unknown keys are ignored', () => expect(q('ring=T4_RING:1').slots).toEqual({}));
  test('each invalid parameter is dropped on its own', () => {
    const r = q('name=%20My%20build%20&city=Atlantis&pick=ring&pq=sword&ptier=9&pench=2');
    expect(r).toMatchObject({ name: 'My build', city: 'Caerleon', pick: null, pq: 'sword', ptier: null, pench: 2 });
    expect(q('city=Martlock&pick=head&ptier=5&pench=7')).toMatchObject({
      city: 'Martlock',
      pick: 'head',
      ptier: 5,
      pench: null,
    });
    expect(q('name=' + 'x'.repeat(61)).name).toBe('');
  });
});

describe('dropInvalidSlots', () => {
  const known = new Map([
    ['SWORD', { slot: 'mainhand' as const, twoHanded: false }],
    ['CLAYMORE', { slot: 'mainhand' as const, twoHanded: true }],
    ['SHIELD', { slot: 'offhand' as const, twoHanded: false }],
    ['HOOD', { slot: 'head' as const, twoHanded: false }],
  ]);
  test('unknown items and items of another slot are dropped', () => {
    expect(
      dropInvalidSlots({ armor: { itemId: 'HOOD', quality: 1 }, head: { itemId: 'NOPE', quality: 1 } }, known),
    ).toEqual({});
  });
  test('an off hand next to a two-handed main hand is dropped', () => {
    const slots = { mainhand: { itemId: 'CLAYMORE', quality: 1 }, offhand: { itemId: 'SHIELD', quality: 1 } };
    expect(dropInvalidSlots(slots, known)).toEqual({ mainhand: slots.mainhand });
    const one = { ...slots, mainhand: { itemId: 'SWORD', quality: 3 } };
    expect(dropInvalidSlots(one, known)).toEqual(one);
  });
});

import { parseCompareQuery } from './query';
describe('parseCompareQuery', () => {
  const p = (s: string) => parseCompareQuery(new URLSearchParams(s));
  test('counts and slugs', () => {
    expect(p('')).toEqual({ empty: true });
    expect(p('ids=')).toEqual({ error: 'count' });
    expect(p('ids=abcdefgh')).toEqual({ error: 'count' });
    expect(p('ids=abcdefgh,abcdefg!')).toEqual({ error: 'count' });
    expect(p('ids=a1234567,b1234567,c1234567,d1234567,e1234567')).toEqual({ error: 'count' });
  });
  test('ref defaults to the first', () => {
    expect(p('ids=a1234567,b1234567')).toEqual({ ids: ['a1234567', 'b1234567'], ref: 0 });
    expect(p('ids=a1234567,b1234567&ref=b1234567')).toEqual({ ids: ['a1234567', 'b1234567'], ref: 1 });
    expect(p('ids=a1234567,b1234567&ref=zzzzzzzz')).toEqual({ ids: ['a1234567', 'b1234567'], ref: 0 });
  });
});
