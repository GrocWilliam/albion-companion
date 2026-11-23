// #81 criteria on docs/architecture.md (crafting architecture). Each test reads the documented text and checks the
// lines the story gives. Layout and table lines are compared with runs of spaces collapsed (column padding is not part
// of the text); bullets and paragraphs are compared as written.
import { describe, expect, test } from 'bun:test';
import { architecture } from '../support/docs.ts';

const sectionOf = (title: string) => architecture.section(title).replace(/\s+/g, ' ');
const linesOf = (title: string) => architecture.sectionLines(title);

describe('docs/architecture.md (crafting architecture)', () => {
  test('given docs/architecture.md, when it is read, then it contains the line `lib/server/<module>/        server-side queries per module (shell, catalog, market, crafting)` and no longer contains `server-side queries per module (shell, catalog, market)` without `crafting`', () => {
    expect(linesOf('Shape and layout')).toContain(
      'lib/server/<module>/ server-side queries per module (shell, catalog, market, crafting)',
    );
    expect(architecture.text()).not.toMatch(/\(shell, catalog, market\)/);
  });

  test('given docs/architecture.md, when it is read, then the `lib/server/crafting/` line names `constants.ts (getGameConstants)`, `data.ts (loadCraftData)`, `evaluate.ts (evaluateCraftRequest)` and `query.ts (zod)`', () => {
    const line = linesOf('Shape and layout').find((l) => l.startsWith('lib/server/crafting/'));
    expect(line).toBeDefined();
    for (const part of [
      'constants.ts (getGameConstants)',
      'data.ts (loadCraftData)',
      'evaluate.ts (evaluateCraftRequest)',
      'query.ts (zod)',
    ]) {
      expect(line!.includes(part)).toBe(true);
    }
  });

  test('given docs/architecture.md, when it is read, then the `lib/calc/` line reads `pure modules: craft.ts (evaluateCraft), itemPower.ts (no network, no db, no clock: "now" is an input)` and the old text `craft.ts, itemPower.ts (no network, no db)` is gone', () => {
    expect(linesOf('Shape and layout')).toContain(
      'lib/calc/ pure modules: craft.ts (evaluateCraft), itemPower.ts (no network, no db, no clock: "now" is an input)',
    );
    expect(architecture.text().includes('craft.ts, itemPower.ts (no network, no db)')).toBe(false);
  });

  test('given docs/architecture.md, when it is read, then it lists `importer/game-constants.json, importer/city-bonuses.json` and `docs/game-constants.md`', () => {
    const layout = sectionOf('Shape and layout');
    expect(layout.includes('importer/game-constants.json, importer/city-bonuses.json')).toBe(true);
    expect(layout.includes('docs/game-constants.md')).toBe(true);
  });

  test('given docs/architecture.md, when it is read, then it contains the three new dependency-rule bullets word for word', () => {
    const rules = linesOf('Dependency rules');
    for (const bullet of [
      '- `lib/calc` may import only other pure `src/lib` files (`age.ts`, `text.ts`); it never reads the clock or hard-codes a numeric game constant: values come from `game_constants` through its `data` argument. Single exception: the item power formula in `itemPower.ts` (300 + 100 × tier + 100 × enchantment + quality bonus 0/20/40/60/100), documented with its wiki source in `docs/game-constants.md`.',
      '- `lib/server/crafting` reads prices only through `lib/server/market/prices.ts` and recipes and items through its own queries on catalog tables; it adds watched items only through `watchMissing`/`updateWatchlist` in `lib/server/market/watchlist.ts`.',
      '- Pages never fetch `/api/craft/evaluate`; `/<lang>/craft` calls `evaluateCraftRequest` from `+page.server.ts`.',
    ]) {
      expect(rules).toContain(bullet);
    }
  });

  test('given docs/architecture.md, when it is read, then the game_constants row of the data model contains `city_bonus:<locationId>:<category or subcategory>` and `The value in force for a key is the row with the latest effective_from ≤ today`, and exactly one table row starts with `| game_constants |`', () => {
    const rows = linesOf('Data model').filter((l) => l.startsWith('| game_constants |'));
    expect(rows.length).toBe(1);
    expect(rows[0]!.includes('city_bonus:<locationId>:<category or subcategory>')).toBe(true);
    expect(rows[0]!.includes('The value in force for a key is the row with the latest effective_from ≤ today')).toBe(
      true,
    );
    expect(rows[0]!.includes('source (url)')).toBe(false);
  });

  test('given docs/architecture.md, when it is read, then it contains the item value paragraph, including `Crafting uses quality 1 prices and recipe variant 0.`', () => {
    const data = sectionOf('Data model');
    const paragraph =
      'Item value (station fee): `items.stats.itemvalue` from the dumps, else Σ count × item value of the variant-0 recipe resources, recursively; unknown → fee 0 with a `station_fee_unknown` warning. Crafting uses quality 1 prices and recipe variant 0.';
    expect(data.includes(paragraph)).toBe(true);
    expect(data.includes('Crafting uses quality 1 prices and recipe variant 0.')).toBe(true);
  });

  test('given docs/architecture.md, when it is read, then the item value paragraph comes after the Locations paragraph', () => {
    const data = sectionOf('Data model');
    const locations = data.indexOf('Locations are seeded by the importer:');
    const item = data.indexOf('Item value (station fee):');
    expect(locations).toBeGreaterThan(-1);
    expect(item).toBeGreaterThan(locations);
  });

  test('given docs/architecture.md, when it is read, then it contains the three new interface bullets, including `POST /api/craft/evaluate`, `500 `constants_missing``, `craftable=1` and `including `--if-empty``', () => {
    const interfaces = linesOf('Interfaces');
    const bullets = interfaces.filter((l) => l.startsWith('- '));
    const find = (part: string) => bullets.some((l) => l.includes(part));
    expect(find('`POST /api/craft/evaluate`')).toBe(true);
    expect(find('500 `constants_missing`')).toBe(true);
    expect(find('`craftable=1`')).toBe(true);
    expect(find('including `--if-empty`')).toBe(true);
  });

  test('given docs/architecture.md, when it is read, then it contains `loaded by the importer from `importer/game-constants.json` and `importer/city-bonuses.json`, on every run`', () => {
    const rules = sectionOf('Dependency rules');
    expect(
      rules.includes(
        'loaded by the importer from `importer/game-constants.json` and `importer/city-bonuses.json`, on every run',
      ),
    ).toBe(true);
    expect(rules.includes('loaded by the importer from `importer/game-constants.json`.')).toBe(false);
  });

  test('given docs/architecture.md, when it is read, then the existing lines `UI messages are flat keys namespaced by prefix: `common_`, `market_`, `craft_`, `builds_`, `glossary_`.` and the `## Data model` and `## Deployment` sections are still present', () => {
    expect(
      architecture
        .text()
        .includes(
          'UI messages are flat keys namespaced by prefix: `common_`, `market_`, `craft_`, `builds_`, `glossary_`.',
        ),
    ).toBe(true);
    expect(architecture.hasLine('## Data model')).toBe(true);
    expect(architecture.hasLine('## Deployment')).toBe(true);
  });
});
