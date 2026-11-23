// #120 criteria on docs/game-constants.md: the Item power section, its wiki source and the changed sentence.
import { describe, expect, test } from 'bun:test';
import { doc } from '../support/docs.ts';

const GAME_CONSTANTS = doc('docs/game-constants.md');
const URL = 'https://wiki.albiononline.com/wiki/Item_Power';
const NEW_SENTENCE = 'No numeric game constant lives in code, except the item power formula (see Item power).';
const OLD_SENTENCE = 'No numeric game constant lives in code.';

// Whitespace runs (line wraps included) collapsed to one space, so a sentence wrapped across lines still matches.
const flat = (text: string) => text.replace(/\s+/g, ' ');

describe('docs/game-constants.md (item power)', () => {
  test('given docs/game-constants.md, then it contains the wiki source https://wiki.albiononline.com/wiki/Item_Power', () => {
    expect(GAME_CONSTANTS.text()).toContain(URL);
  });

  test('given docs/game-constants.md, then the Item power section gives the quality bonuses 0, 20, 40, 60 and 100', () => {
    const section = GAME_CONSTANTS.section('Item power');
    expect(section).not.toBe('');
    for (const bonus of ['0', '20', '40', '60', '100']) {
      expect(section).toMatch(new RegExp(`(^|[^0-9])${bonus}([^0-9]|$)`, 'm'));
    }
  });

  test('given docs/game-constants.md, then the Item power section gives the formula 300 + 100 × tier + 100 × enchantment', () => {
    expect(flat(GAME_CONSTANTS.section('Item power'))).toContain('300 + 100 × tier + 100 × enchantment');
  });

  test('given docs/game-constants.md, then it contains the sentence "No numeric game constant lives in code, except the item power formula (see Item power)."', () => {
    expect(flat(GAME_CONSTANTS.text())).toContain(NEW_SENTENCE);
  });

  test('given docs/game-constants.md, then the old sentence "No numeric game constant lives in code." is gone', () => {
    expect(flat(GAME_CONSTANTS.text())).not.toContain(OLD_SENTENCE);
  });
});
