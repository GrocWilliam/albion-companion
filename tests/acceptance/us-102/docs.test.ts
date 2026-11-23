// #102 criteria on docs/architecture.md: the ranking and price-gap entries, word for word.
import { describe, expect, test } from 'bun:test';
import { architecture } from '../support/docs.ts';

const LAYOUT = 'Shape and layout';
const RANKING_LINE = '  lib/server/crafting/ranking.ts  rankCrafts: a category\'s recipes evaluated with evaluateCraft on one shared CraftData (loadCraftDataMany), cached';
const GAPS_LINE = '  lib/server/market/gaps.ts    getPriceGaps: cheapest instant buy (crafting cities) vs best instant sell (all 8 locations), margin after tax, cached';
const CONSTANTS_LINE = '  lib/server/shell/constants.ts  getGameConstants (crafting/constants.ts re-exports it), getConstantsVersion';
const SCRIPTS_LINE = 'scripts/                      check-i18n.ts, test-db.ts (test Postgres via initdb + pg_ctl), go-checks.sh, seed-ranking.ts + load-ranking.ts (ranking load test)';

const DEPENDENCY_BULLETS = [
  '- `game_constants` is read only through `getGameConstants` in `lib/server/shell/constants.ts` (`crafting/constants.ts` re-exports it); `market` and `crafting` both use it.',
  '- Every craft profit, including the ranking, comes from `evaluateCraft`; no other module computes a craft profit.',
  '- Test scripts (`scripts/seed-ranking.ts`) may write any table of a throwaway test database; the writer rules above apply to the app, collector and importer.',
];

const INTERFACE_BULLETS = [
  '- `GET /api/craft/ranking?category=&craftCity=&sort=profit|margin&focus=&premium=&buyStrategy=&sellStrategy=&server=&lang=&limit=&offset=` → `{items: [{itemId, name, profitPerBatch, profitPerUnit, margin, stale, warnings}], total, constantsVersion}`; null sort values last by name; 400 `invalid_query`, 500 `constants_missing`; unknown category = empty list. Loaded with one query per kind of data (recipes, items, prices, volumes, constants).',
  '- `GET /api/prices/gaps?item=|category=&quality=&premium=&server=&lang=&limit=&offset=` → `{items: [{itemId, name, buyCity, buyPrice, buyDate, sellCity, sellPrice, sellDate, margin, marginPct, stale}], total}`; exactly one of `item`/`category`, else 400 `invalid_query`; positive margins only, by margin descending.',
  '- Ranking and gaps responses are cached server-side `PRICE_CACHE_SECONDS` per parameter set (pagination excluded); pages `/<lang>/craft/ranking` and `/<lang>/market/routes` call `rankCrafts`/`getPriceGaps` from `+page.server.ts`.',
];

const TESTING_BULLET =
  '- `make test` ends with `make load`: `scripts/load-ranking.ts` seeds 2,000 craftable items of one category (`scripts/seed-ranking.ts`) on a test database, starts the built app and fails when the p95 of 50 warm `/api/craft/ranking` requests reaches 300 ms.';

const layoutLines = () => architecture.section(LAYOUT).split('\n');

describe('docs/architecture.md (ranking and city price gaps)', () => {
  test('given the repository, when its Shape and layout section is read, then it contains the lib/server/crafting/ranking.ts line word for word', () => {
    expect(layoutLines()).toContain(RANKING_LINE);
  });

  test('given the repository, when its Shape and layout section is read, then it contains the lib/server/market/gaps.ts line word for word', () => {
    expect(layoutLines()).toContain(GAPS_LINE);
  });

  test('given the repository, when its Shape and layout section is read, then it contains the lib/server/shell/constants.ts line word for word', () => {
    expect(layoutLines()).toContain(CONSTANTS_LINE);
  });

  test('given the repository, when its Shape and layout section is read, then the ranking.ts line comes right after the lib/server/crafting/ line', () => {
    const lines = layoutLines();
    const crafting = lines.findIndex((l) => l.startsWith('  lib/server/crafting/'));
    expect(crafting).toBeGreaterThanOrEqual(0);
    expect(lines[crafting + 1]).toBe(RANKING_LINE);
  });

  test('given the repository, when its Shape and layout section is read, then it has exactly one line starting with scripts/', () => {
    expect(layoutLines().filter((l) => l.startsWith('scripts/'))).toHaveLength(1);
  });

  test('given the repository, when its Shape and layout section is read, then the scripts/ line is the new one word for word', () => {
    expect(layoutLines()).toContain(SCRIPTS_LINE);
  });

  test('given the repository, when its Dependency rules section is read, then it contains the three new bullets word for word', () => {
    const lines = architecture.section('Dependency rules').split('\n');
    for (const bullet of DEPENDENCY_BULLETS) {
      expect(lines).toContain(bullet);
    }
  });

  test('given the repository, when its Interfaces section is read, then it contains the three new bullets word for word', () => {
    const lines = architecture.section('Interfaces').split('\n');
    for (const bullet of INTERFACE_BULLETS) {
      expect(lines).toContain(bullet);
    }
  });

  test('given the repository, when its Testing section is read, then it contains the make load bullet word for word', () => {
    expect(architecture.section('Testing').split('\n')).toContain(TESTING_BULLET);
  });
});
