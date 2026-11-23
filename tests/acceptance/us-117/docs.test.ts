// #117 criteria on docs/architecture.md, docs/ui.md and CLAUDE.md (the builds architecture and the Armory screens).
// Each test reads the documented text and checks the lines the story gives. Layout and table lines are compared with
// runs of spaces collapsed (column padding is not part of the text); bullets and paragraphs are compared as written.
import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { architecture, claudeMd, doc } from '../support/docs.ts';

const ui = doc('docs/ui.md');
const ROOT = resolve(import.meta.dir, '../../..');

// Whole-token match: the id is not a part of a longer id (`builds-new` inside `builds-new-x`).
const hasToken = (text: string, token: string) =>
  new RegExp(`(^|[^A-Za-z0-9_-])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9_-]|$)`).test(text);

const ARMORY_IDS = [
  'builds-new',
  'builds-saved-list',
  'builds-saved-item',
  'builds-saved-empty',
  'build-slot-<slot>',
  'build-slot-search',
  'build-search-result',
  'build-quality-select',
  'build-offhand-note',
  'build-name-input',
  'build-save',
  'build-save-error',
  'build-share-link',
  'build-edit-link',
  'build-city-select',
  'build-ip',
  'build-stat-row',
  'build-cost',
  'build-cost-partial',
  'build-cost-item',
  'build-cost-excluded',
  'builds-error',
];

const COMPARE_IDS = ['compare-column', 'compare-row', 'compare-diff', 'compare-best', 'compare-error'];

const BUILDS_ROW_OLD = '| `/builds`, `/builds/[slug]`, `/builds/compare` |';

// The Pages table row whose first cell is exactly `route`; cells are the trimmed text between the pipes.
const pagesRow = (route: string) => {
  const line = ui.sectionLines('Pages').find((l) => l.startsWith(`| \`${route}\` |`));
  return line ? line.split('|').slice(1, -1).map((c) => c.trim()) : undefined;
};

describe('docs/architecture.md (builds architecture)', () => {
  test('given docs/architecture.md, when it is read, then `## Shape and layout` contains the six new builds lines, and still contains the `lib/calc/` pure-modules line', () => {
    const layout = architecture.sectionLines('Shape and layout');
    for (const line of [
      'src/params/slug.ts route matcher: 8 characters [A-Za-z0-9]',
      'lib/server/builds/ query.ts (zod), builds.ts (createBuild, getBuild, getBuilds, loadBuildItems), sheet.ts (getBuildSheet)',
      'lib/calc/build.ts buildItemPower, buildStats, buildCost, compareBuilds (pure)',
      'lib/calc/buildFields.ts SLOTS, GEAR_SLOTS, THEMES, STAT_FIELDS (pure data, shared with the importer)',
      'src/lib/buildLabels.ts statLabel, themeLabel (Paraglide, static map)',
      'src/lib/savedBuilds.ts saved build slugs in localStorage (ac.savedBuilds, max 20)',
    ]) {
      expect(layout).toContain(line);
    }
    expect(layout).toContain(
      'lib/calc/ pure modules: craft.ts (evaluateCraft), itemPower.ts (no network, no db, no clock: "now" is an input)',
    );
  });

  test('given docs/architecture.md, when it is read, then `## Dependency rules` contains the new `lib/calc` bullet with `Single exception: the item power formula in `itemPower.ts``', () => {
    const rules = architecture.sectionLines('Dependency rules');
    expect(rules).toContain(
      '- `lib/calc` may import only other pure `src/lib` files (`age.ts`, `text.ts`); it never reads the clock or hard-codes a numeric game constant: values come from `game_constants` through its `data` argument. Single exception: the item power formula in `itemPower.ts` (300 + 100 × tier + 100 × enchantment + quality bonus 0/20/40/60/100), documented with its wiki source in `docs/game-constants.md`.',
    );
    expect(architecture.sectionLines('Dependency rules').join('\n')).toContain('Single exception: the item power formula in `itemPower.ts`');
  });

  test('given docs/architecture.md, when it is read, then `## Dependency rules` contains the watchlist bullet naming `updateWatchlist` or `watchMissing`', () => {
    expect(architecture.sectionLines('Dependency rules')).toContain(
      '- Other modules add watched items through `updateWatchlist` or `watchMissing` in `lib/server/market/watchlist.ts`, never by writing `watchlist` themselves.',
    );
  });

  test('given docs/architecture.md, when it is read, then `## Dependency rules` contains the three new builds bullets word for word', () => {
    const rules = architecture.sectionLines('Dependency rules');
    for (const bullet of [
      '- Item power, build stats, build cost and build comparisons come only from `lib/calc/itemPower.ts` and `lib/calc/build.ts`; `lib/server/builds` reads prices only through `lib/server/market/prices.ts` and items through its own queries on `items`.',
      '- Slots and stat fields are defined only in `lib/calc/buildFields.ts`, matching `docs/dumps.md`.',
      '- Builds are immutable: `builds` rows are only inserted (`createBuild`), never updated or deleted.',
    ]) {
      expect(rules).toContain(bullet);
    }
  });

  test('given docs/architecture.md, when it is read, then the old watchlist bullet `through `updateWatchlist` in `lib/server/market/watchlist.ts`, never by writing` is gone', () => {
    expect(architecture.text()).not.toContain(
      'through `updateWatchlist` in `lib/server/market/watchlist.ts`, never by writing',
    );
  });

  test('given docs/architecture.md, when it is read, then the `items` row of the data model contains `plus `slot` (one of 10 slots), `twoHanded` (bool), `values``', () => {
    const rows = architecture.sectionLines('Data model').filter((l) => l.startsWith('| items |'));
    expect(rows.length).toBe(1);
    expect(rows[0]!).toContain('plus `slot` (one of 10 slots), `twoHanded` (bool), `values`');
  });

  test('given docs/architecture.md, when it is read, then exactly one data-model row starts with `| builds |` and it contains `slug (8 characters [A-Za-z0-9])` and `slots (jsonb `{<slot>: {itemId, quality}}`)`', () => {
    const rows = architecture.sectionLines('Data model').filter((l) => l.startsWith('| builds |'));
    expect(rows.length).toBe(1);
    expect(rows[0]!).toContain('slug (8 characters [A-Za-z0-9])');
    expect(rows[0]!).toContain('slots (jsonb `{<slot>: {itemId, quality}}`)');
  });

  test('given docs/architecture.md, when it is read, then `## Interfaces` has one bullet containing `POST /api/builds`, `two_handed_conflict`, `build_not_found` and `GET /api/builds/:slug/sheet`', () => {
    const bullets = architecture.sectionLines('Interfaces').filter((l) => l.startsWith('- '));
    expect(
      bullets.some(
        (l) =>
          l.includes('POST /api/builds') &&
          l.includes('two_handed_conflict') &&
          l.includes('build_not_found') &&
          l.includes('GET /api/builds/:slug/sheet'),
      ),
    ).toBe(true);
  });

  test('given docs/architecture.md, when it is read, then `## Interfaces` has a bullet containing `/<lang>/builds/compare`', () => {
    const bullets = architecture.sectionLines('Interfaces').filter((l) => l.startsWith('- '));
    expect(bullets.some((l) => l.includes('/<lang>/builds/compare'))).toBe(true);
  });

  test('given docs/architecture.md, when it is read, then the `craftable=1` bullet also contains `slot=<slot>`', () => {
    const bullets = architecture.sectionLines('Interfaces').filter((l) => l.startsWith('- '));
    const craftable = bullets.find((l) => l.includes('`craftable=1`'));
    expect(craftable).toBeDefined();
    expect(craftable!).toContain('`slot=<slot>`');
  });

  test('given docs/architecture.md, when it is read, then `## Deployment` contains `src/lib/calc/buildFields.ts`', () => {
    expect(architecture.sectionLines('Deployment').join('\n')).toContain('src/lib/calc/buildFields.ts');
    expect(architecture.sectionLines('Deployment')).toContain(
      'The runtime image also copies `src/lib/calc/buildFields.ts`, imported by the importer.',
    );
  });
});

describe('docs/ui.md (Armory and compare)', () => {
  test('given docs/ui.md, when it is read, then `## Test ids` lists every Armory id', () => {
    const ids = ui.section('Test ids');
    for (const id of ARMORY_IDS) {
      expect(ids.includes(id) || hasToken(ids, id)).toBe(true);
    }
    const armoryLine = ui.sectionLines('Test ids').find((l) => l.startsWith('- Armory:'));
    expect(armoryLine).toBeDefined();
    for (const id of ARMORY_IDS) {
      expect(armoryLine!.includes(`\`${id}\``)).toBe(true);
    }
  });

  test('given docs/ui.md, when it is read, then `## Test ids` lists every compare id', () => {
    const ids = ui.section('Test ids');
    for (const id of COMPARE_IDS) {
      expect(hasToken(ids, id)).toBe(true);
    }
  });

  test('given docs/ui.md, when it is read, then `## Test ids` still lists `builds-coming-soon` as retired', () => {
    const ids = ui.section('Test ids');
    expect(hasToken(ids, 'builds-coming-soon')).toBe(true);
    const line = ui.sectionLines('Test ids').find((l) => hasToken(l, 'builds-coming-soon'));
    expect(line).toBeDefined();
    expect(line!).toContain('retired');
  });

  test('given docs/ui.md, when it is read, then the Pages table has rows for `/builds/new`, `/builds/[slug]` and `/builds/compare`, each with `builds` in its Spec column', () => {
    for (const route of ['/builds/new', '/builds/[slug]', '/builds/compare']) {
      const cells = pagesRow(route);
      expect(cells).toBeDefined();
      expect(cells!.at(-1)).toBe('builds');
    }
  });

  test('given docs/ui.md, when it is read, then the Pages table no longer has the combined `/builds`, `/builds/[slug]`, `/builds/compare` row', () => {
    expect(ui.text().includes(BUILDS_ROW_OLD)).toBe(false);
  });

  test('given docs/ui.md, when it is read, then a `## Armory (builds)` section exists', () => {
    expect(ui.hasLine('## Armory (builds)')).toBe(true);
  });

  test('given docs/ui.md, when it is read, then the Armory section gives the slot order, the quality select and the two-handed off-hand note', () => {
    const section = ui.section('Armory (builds)');
    expect(section.replace(/\s+/g, ' ')).toContain(
      'main hand, off hand, head, armor, shoes, cape, bag, mount, food, potion',
    );
    expect(section).toMatch(/quality/i);
    expect(section).toMatch(/two-handed|two handed/i);
    expect(section).toMatch(/disabled/i);
  });

  test('given docs/ui.md, when it is read, then the Armory section names the slot search params `pick`, `pq`, `ptier`, `pench`', () => {
    const section = ui.section('Armory (builds)');
    for (const name of ['pick', 'pq', 'ptier', 'pench']) {
      expect(section.includes(`\`${name}\``)).toBe(true);
    }
  });

  test('given docs/ui.md, when it is read, then the Armory section describes the sheet: item power, the five themes, the base-quality note, the cost with partial marker and excluded flag', () => {
    const section = ui.section('Armory (builds)');
    expect(section).toMatch(/item power/i);
    for (const theme of ['offence', 'defence', 'utility', 'movement', 'other']) {
      expect(section.toLowerCase().includes(theme)).toBe(true);
    }
    expect(section).toContain('Stats at base quality');
    expect(section).toMatch(/partial/i);
    expect(section).toMatch(/excluded/i);
  });

  test('given docs/ui.md, when it is read, then the Armory section describes the compare table: reference column, relative difference, best value by icon and border', () => {
    const section = ui.section('Armory (builds)');
    expect(section).toMatch(/reference/i);
    expect(section).toMatch(/relative/i);
    expect(section).toMatch(/icon/i);
    expect(section).toMatch(/border/i);
  });

  test('given docs/ui.md, when it is read, then the Armory section lists the states: EmptyState, `builds-error` crimson panel with status 200, `compare-error` crimson panel', () => {
    const section = ui.section('Armory (builds)');
    expect(section).toContain('EmptyState');
    expect(section).toContain('builds-error');
    expect(section).toMatch(/status 200/);
    expect(section).toContain('compare-error');
    expect(section).toMatch(/crimson/i);
  });
});

describe('CLAUDE.md (builds layout bullet)', () => {
  test('given CLAUDE.md, when it is read, then `## Layout` has the builds bullet pointing at docs/architecture.md', () => {
    expect(claudeMd.sectionLines('Layout')).toContain(
      '- builds module: see `docs/architecture.md` (lib/server/builds, lib/calc/build.ts, buildFields.ts)',
    );
  });
});

describe('docs/architecture.md and docs/ui.md: unchanged frozen points', () => {
  test('given the repo, when `bash tests/acceptance/us-81/run.sh` checks its docs, then the us-81 docs test passes after the update', () => {
    // The us-81 run.sh also runs make test (toolchain.test.ts); CI runs that run.sh on its own. Here only its docs
    // test, which pins the lib/calc bullet this story changes, runs in a child process.
    const result = spawnSync(process.execPath, ['test', './tests/acceptance/us-81/docs.test.ts'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 120000,
    });
    expect(result.status).toBe(0);
  }, 180000);
});
