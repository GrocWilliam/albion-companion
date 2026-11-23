// #104: catalogs and docs/ui.md.
import { describe, expect, test } from 'bun:test';
import { checkI18n, messageKeys } from '../support/i18n.ts';
import { doc } from '../support/docs.ts';
import { ROOT } from '../support/repo.ts';

describe('catalogs', () => {
  test('make i18n passes, both catalogs hold market_routes_ keys and every new key starts with market_routes_', async () => {
    const r = await checkI18n();
    expect(r.code).toBe(0);
    const en = messageKeys('en.json');
    expect(en.some((k) => k.startsWith('market_routes_'))).toBe(true);
    expect(messageKeys('fr.json').some((k) => k.startsWith('market_routes_'))).toBe(true);
    // Keys added by this story: those absent from the commit before it (skipped when that commit is not available).
    const base = Bun.spawnSync(['git', 'show', '70a7ea1:messages/en.json'], { cwd: ROOT, stdout: 'pipe', stderr: 'pipe' });
    if (base.exitCode === 0) {
      const old = new Set(Object.keys(JSON.parse(base.stdout.toString())));
      for (const k of en.filter((k) => !old.has(k))) expect(k.startsWith('market_routes_')).toBe(true);
    }
  });
});

describe('docs/ui.md', () => {
  const ui = doc('docs/ui.md');
  const row = '| `/market/routes` | Trade routes: city price gaps for an item or category, linked from `/market` | market |';
  test('the Pages table holds the /market/routes row exactly, right after the /market/gold row', () => {
    const lines = ui.text().split('\n');
    const i = lines.findIndex((l) => l.startsWith('| `/market/gold`'));
    expect(i).toBeGreaterThan(-1);
    expect(lines[i + 1].trim().replace(/\s+/g, ' ')).toBe(row);
    expect(lines.some((l) => l.startsWith('| `/craft`'))).toBe(true);
  });
  test('the Test ids section has a Trade routes line naming the six ids', () => {
    const line = ui
      .section('Test ids')
      .split('\n')
      .find((l) => /^- Trade routes:/.test(l));
    expect(line).toBeDefined();
    for (const id of ['routes-input', 'routes-table', 'routes-row', 'routes-empty', 'routes-error', 'market-routes-link'])
      expect(line!.includes('`' + id + '`')).toBe(true);
  });
});
