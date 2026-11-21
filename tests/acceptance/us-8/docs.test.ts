// #8 criterion on docs/dumps.md.
import { describe, expect, test } from 'bun:test';
import { doc } from '../support/docs.ts';

const dumps = doc('docs/dumps.md');

describe('docs/dumps.md', () => {
  for (const term of ['UniqueName', 'EN-US', 'FR-FR', 'craftingrequirements', 'craftresource', '@enchantmentlevel']) {
    test(`mentions ${term}`, () => {
      expect(dumps.text()).toContain(term);
    });
  }

  // An enchanted resource maps to an item id such as T5_METALBAR_LEVEL2@2: the _LEVEL<n> name with an @<n> suffix.
  test('gives an example of an enchanted resource reference mapped to its item id', () => {
    expect(dumps.text()).toMatch(/\bT[1-8]_[A-Z0-9_]+_LEVEL([1-4])@\1\b/);
  });
});
