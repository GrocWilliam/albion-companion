// #107: catalogs and docs/ui.md.
import { describe, expect, test } from 'bun:test';
import { doc } from '../support/docs.ts';
import { checkI18n, messageKeys } from '../support/i18n.ts';
import { ROOT } from '../support/repo.ts';

describe('catalogs', () => {
  test('make i18n passes, both catalogs hold craft_ranking_ keys and every new key starts with craft_ranking_', async () => {
    const r = await checkI18n();
    expect(r.code).toBe(0);
    const en = messageKeys('en.json');
    expect(en.some((k) => k.startsWith('craft_ranking_'))).toBe(true);
    expect(messageKeys('fr.json').some((k) => k.startsWith('craft_ranking_'))).toBe(true);
    // Keys added by this story: those absent from the commit before it (skipped when that commit is not available).
    const base = Bun.spawnSync(['git', 'show', '5a0714c:messages/en.json'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
    if (base.exitCode === 0) {
      const old = new Set(Object.keys(JSON.parse(base.stdout.toString())));
      for (const k of en.filter((k) => !old.has(k))) expect([k, k.startsWith('craft_ranking_')]).toEqual([k, true]);
    }
  });
});

describe('docs/ui.md', () => {
  const ui = doc('docs/ui.md');
  test('the Test ids section has a Ranking line naming the six ids', () => {
    const line = ui
      .section('Test ids')
      .split('\n')
      .find((l) => /^- Ranking:/.test(l));
    expect(line).toBeDefined();
    for (const id of [
      'ranking-category-select', 'ranking-city-select', 'ranking-sort-select', 'ranking-table', 'ranking-row', 'ranking-empty',
    ])
      expect([id, line!.includes('`' + id + '`')]).toEqual([id, true]);
  });
});
