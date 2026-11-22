// #87 criteria on docs/ui.md (the Forge calculator design). Each test reads the documented text; no assertion lives in
// the support layer. Section and test-id lines are matched as written, with ids matched as whole tokens.
import { describe, expect, test } from 'bun:test';
import { doc } from '../support/docs.ts';

const ui = doc('docs/ui.md');

// The `## ` heading that names both Forge and craft (the story fixes the words, not the rest of the title).
const forgeHeading = () =>
  ui
    .text()
    .split('\n')
    .find((l) => l.startsWith('## ') && l.includes('Forge') && l.includes('craft'));
const forgeSection = () => {
  const heading = forgeHeading();
  return heading ? ui.section(heading.slice('## '.length).trim()) : '';
};
const testIdsSection = () => ui.section('Test ids');

// Whole-token match: the id is not a part of a longer id (`home-recent-item` inside `home-recent-items`).
const hasToken = (text: string, token: string) =>
  new RegExp(`(^|[^A-Za-z0-9_-])${token}([^A-Za-z0-9_-]|$)`).test(text);

const FORGE_TEST_IDS = [
  'craft-item-input',
  'craft-batches',
  'craft-city-select',
  'craft-buy-city-select',
  'craft-sell-city-select',
  'craft-focus',
  'craft-premium',
  'craft-result',
  'craft-profit',
  'craft-margin',
  'craft-stale-banner',
  'craft-warning',
  'craft-tree',
  'craft-tree-toggle',
  'craft-shopping-list',
  'craft-constants-version',
  'craft-item-option',
  'craft-error',
];

describe('docs/ui.md (Forge calculator)', () => {
  test('given docs/ui.md, when it is read, then it has a section whose heading contains `Forge` and `craft`, describing `/<lang>/craft`', () => {
    expect(forgeHeading()).toBeDefined();
    expect(forgeSection().includes('/<lang>/craft')).toBe(true);
  });

  test('given docs/ui.md, when it is read, then it names each query parameter `item`, `batches`, `craftCity`, `buyCity`, `sellCity`, `focus`, `premium`, `buy`, `sell`, `fee`, `craft`', () => {
    const section = forgeSection();
    for (const name of [
      'item',
      'batches',
      'craftCity',
      'buyCity',
      'sellCity',
      'focus',
      'premium',
      'buy',
      'sell',
      'fee',
      'craft',
    ]) {
      // Written as a backticked parameter: `name`, or `name=...` when it shows a value.
      expect(new RegExp('`' + name + '(=|`)').test(section)).toBe(true);
    }
  });

  test('given docs/ui.md, when it is read, then it lists the states: no item, candidates, no match, success, stale banner, and database/constants error with the crimson panel', () => {
    const section = forgeSection();
    expect(/no\s+`?item`?/i.test(section)).toBe(true);
    expect(/candidate/i.test(section)).toBe(true);
    expect(/no match|none match|empty state/i.test(section)).toBe(true);
    expect(/success/i.test(section)).toBe(true);
    expect(/stale/i.test(section) && /banner/i.test(section)).toBe(true);
    expect(/error/i.test(section) && /database|constants/i.test(section)).toBe(true);
    expect(/crimson/i.test(section)).toBe(true);
  });

  test('given docs/ui.md, when it is read, then each of the 18 Forge test ids appears in it', () => {
    expect(FORGE_TEST_IDS.length).toBe(18);
    const ids = testIdsSection();
    for (const id of FORGE_TEST_IDS) {
      expect(hasToken(ids, id)).toBe(true);
    }
  });

  test('given docs/ui.md, when it is read, then the Test ids list has the Forge line with the 18 ids, in the story order', () => {
    const expected = '- Forge: ' + FORGE_TEST_IDS.map((id) => `\`${id}\``).join(', ');
    expect(testIdsSection().split('\n').includes(expected)).toBe(true);
  });

  test('given docs/ui.md, when it is read, then `craft-coming-soon` still appears, with the word `retired` on the same line', () => {
    const lines = ui.text().split('\n');
    expect(lines.some((l) => hasToken(l, 'craft-coming-soon') && /retired/i.test(l))).toBe(true);
  });

  test('given docs/ui.md, when it is read, then `builds-coming-soon` is still listed', () => {
    expect(hasToken(testIdsSection(), 'builds-coming-soon')).toBe(true);
  });

  test('given docs/ui.md, when it is read, then the `/craft` row of the pages table stays', () => {
    const row = ui
      .text()
      .split('\n')
      .find((l) => l.startsWith('| `/craft`'));
    expect(row).toBeDefined();
  });
});
