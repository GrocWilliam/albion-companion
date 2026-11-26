// #142 criteria on docs/architecture.md and docs/ui.md (the v1 polish architecture). Each test reads the documented
// text and checks the lines the story gives. Layout and table lines are compared with runs of spaces collapsed (column
// padding is not part of the text); bullets and paragraphs are compared as written.
import { describe, expect, test } from 'bun:test';
import { architecture, claudeMd, uiDoc } from '../support/docs.ts';

const NEW_LAYOUT_LINES = [
  'src/lib/ui/ornaments/ original inline SVG ornaments (CC0, aria-hidden); no game artwork',
  'src/lib/ui/color-pairs.ts pure extractor of text/background token pairs from component sources (contrast test)',
  'tests/support/ app, browser, fake AODP, e2e seed (seedE2e), axe, keyboard and motion helpers',
  'scripts/backup.sh, scripts/restore.sh one pg_dump -Fc run (keeps 7) / pg_restore into $DATABASE_URL',
  'docs/operations.md production runbook; docs/acceptance.md: success criteria → covering tests',
];

const DEPENDENCY_BULLETS = [
  '- `tests/support` and `tests/e2e` never import `tests/acceptance/`.',
  '- Accessibility checks use `axe-core` (dev dependency) injected through `playwright-core`; violations are fixed in components, never disabled.',
  '- Every colour pair used in components must be listed in `src/lib/ui/contrast-pairs.ts`; the contrast test extracts the pairs from the sources.',
  '- Every `transition-*`/`animate-*` utility has its `motion-reduce:` counterpart.',
  '- Non-native popups (e.g. SlotSearch) close on Escape and return focus to their trigger.',
];

const CONFIG_ROWS = [
  '| `BACKUP_ENABLED` | `1` | Entrypoint runs `scripts/backup.sh` daily at 04:00 UTC |',
  '| `BACKUP_DIR` | `/var/lib/postgresql/backups` | Backup files `albion-YYYY-MM-DD.dump`, 7 newest kept |',
];

const COMPOSE_LINE =
  '- `docker-compose.yml` (web, postgres) is kept for production, with a `backups` volume on the web service; the forge never uses it.';

const BACKUP_BULLET =
  '- The entrypoint starts a background backup loop (`BACKUP_ENABLED=1`) that runs `scripts/backup.sh` at 04:00 UTC; a failed backup is logged and the app keeps running. Restore with `scripts/restore.sh <file>`. Operations are documented in `docs/operations.md`.';

const TESTING_BULLETS = [
  '- e2e tests use `seedE2e` (fixture import, collector run once against the fake AODP with dates shifted to now, two saved builds); they cover axe (every docs/ui.md page × en/fr), keyboard walks, reduced motion, screen states and the three docs/prd.md journeys.',
  '- `docs/acceptance.md` maps every success criterion to a test; `scripts/acceptance-doc.test.ts` checks it.',
  '- `scripts/backup.test.ts` restores a backup into a second test database and compares row counts per table.',
  '- Tests start the entrypoint with `COLLECTOR_ENABLED=0 BACKUP_ENABLED=0`.',
];

const UI_SHARED_COMPONENTS_PARAGRAPH_TERMS = [
  'PageHeading',
  'src/lib/ui/ornaments/',
  'CC0',
  'aria-hidden',
];

const UI_RULE_BULLETS = [
  '- Reduced motion: every `transition-*`/`animate-*` utility has a `motion-reduce:` counterpart, so nothing moves under `prefers-reduced-motion: reduce`.',
  '- Popups that are not a native `<select>` (the Armory slot search) close on Escape and return focus to the control that opened them.',
];

const UI_SCREEN_STATE_BULLETS = [
  '- `/market`: database error → crimson panel `market-error` (status 200); no result → `market-empty`.',
  '- `/builds/compare` with no `ids` parameter → EmptyState `compare-empty` with a link to `/<lang>/builds`; a wrong number of ids, a malformed id or an unknown slug → `compare-error`.',
];

const UI_TEST_IDS_BULLET = '- States: `market-error`, `compare-empty`';

describe('docs/architecture.md (v1 polish: layout)', () => {
  for (const line of NEW_LAYOUT_LINES) {
    test(`given docs/architecture.md, when ## Shape and layout is read (runs of spaces collapsed), then it contains the line "${line}"`, () => {
      expect(architecture.sectionLines('Shape and layout')).toContain(line);
    });
  }

  test('given docs/architecture.md, when ## Shape and layout is read, then it still has a line with tests/support/ and "app and browser helpers for e2e"', () => {
    const lines = architecture.sectionLines('Shape and layout');
    expect(lines.some((l) => l.includes('tests/support/') && l.includes('app and browser helpers for e2e'))).toBe(true);
  });

  test('given docs/architecture.md, when ## Shape and layout is read, then exactly one line starts with tests/acceptance/support/', () => {
    const lines = architecture.sectionLines('Shape and layout');
    expect(lines.filter((l) => l.startsWith('tests/acceptance/support/'))).toHaveLength(1);
  });

  test('given docs/architecture.md, when ## Shape and layout is read, then the tests/acceptance/support/ line says "shared acceptance helpers (not frozen; may re-export tests/support)"', () => {
    const lines = architecture.sectionLines('Shape and layout');
    const line = lines.find((l) => l.startsWith('tests/acceptance/support/'));
    expect(line).toBeDefined();
    expect(line!.includes('shared acceptance helpers (not frozen; may re-export tests/support)')).toBe(true);
  });
});

describe('docs/architecture.md (v1 polish: dependency rules)', () => {
  for (const bullet of DEPENDENCY_BULLETS) {
    test(`given docs/architecture.md, when ## Dependency rules is read, then it contains the bullet "${bullet}" verbatim`, () => {
      expect(architecture.section('Dependency rules').split('\n')).toContain(bullet);
    });
  }
});

describe('docs/architecture.md (v1 polish: configuration)', () => {
  for (const row of CONFIG_ROWS) {
    test(`given docs/architecture.md, when ## Configuration (env vars) is read, then it has the row "${row}"`, () => {
      expect(architecture.sectionLines('Configuration (env vars)')).toContain(row);
    });
  }
});

describe('docs/architecture.md (v1 polish: deployment)', () => {
  test('given docs/architecture.md, when ## Deployment is read, then it contains the compose line verbatim', () => {
    expect(architecture.section('Deployment').split('\n')).toContain(COMPOSE_LINE);
  });

  test('given docs/architecture.md, when it is read, then the old compose text "(web, collector, postgres)" is gone', () => {
    expect(architecture.text().includes('(web, collector, postgres)')).toBe(false);
  });

  test('given docs/architecture.md, when ## Deployment is read, then it has exactly one docker-compose.yml bullet', () => {
    const lines = architecture.section('Deployment').split('\n');
    expect(lines.filter((l) => l.startsWith('- `docker-compose.yml`'))).toHaveLength(1);
  });

  test('given docs/architecture.md, when ## Deployment is read, then it contains the backup-loop bullet verbatim', () => {
    expect(architecture.section('Deployment').split('\n')).toContain(BACKUP_BULLET);
  });
});

describe('docs/architecture.md (v1 polish: testing)', () => {
  for (const bullet of TESTING_BULLETS) {
    test(`given docs/architecture.md, when ## Testing is read, then it contains the bullet "${bullet}" verbatim`, () => {
      expect(architecture.section('Testing').split('\n')).toContain(bullet);
    });
  }
});

describe('docs/ui.md (v1 polish)', () => {
  test('given docs/ui.md, when ## Shared components is read, then it mentions PageHeading, src/lib/ui/ornaments/, CC0 and aria-hidden', () => {
    const section = uiDoc.section('Shared components (`src/lib/ui`, Tailwind utilities only)');
    for (const term of UI_SHARED_COMPONENTS_PARAGRAPH_TERMS) {
      expect(section.includes(term)).toBe(true);
    }
  });

  for (const bullet of UI_RULE_BULLETS) {
    test(`given docs/ui.md, when ## Rules is read, then it contains the bullet "${bullet}" verbatim`, () => {
      expect(uiDoc.section('Rules').split('\n')).toContain(bullet);
    });
  }

  for (const bullet of UI_SCREEN_STATE_BULLETS) {
    test(`given docs/ui.md, when ## Screen states is read, then it contains the bullet "${bullet}" verbatim`, () => {
      expect(uiDoc.section('Screen states').split('\n')).toContain(bullet);
    });
  }

  test('given docs/ui.md, when ## Test ids is read, then it lists market-error and compare-empty', () => {
    const section = uiDoc.section('Test ids');
    expect(section.split('\n')).toContain(UI_TEST_IDS_BULLET);
    expect(section.includes('market-error')).toBe(true);
    expect(section.includes('compare-empty')).toBe(true);
  });
});

describe('CLAUDE.md (still links the docs)', () => {
  test('given CLAUDE.md, when it is read, then it still links docs/architecture.md and docs/ui.md', () => {
    expect(claudeMd.text().includes('](docs/architecture.md)')).toBe(true);
    expect(claudeMd.text().includes('](docs/ui.md)')).toBe(true);
  });
});
