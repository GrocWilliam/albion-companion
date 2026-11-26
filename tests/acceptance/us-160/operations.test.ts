// #160 criteria on docs/operations.md (the production runbook) and CLAUDE.md. Documentation only: each test reads the
// documented text (no server, network or database). Words and numbers are matched as whole tokens, so "PORT" does not
// pass on "DEFAULT_PORT" and "7" does not pass on "17".
import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { architecture, claudeMd, operations } from '../support/docs.ts';
import { ROOT } from '../support/repo.ts';

const SECTIONS = [
  'Running with docker-compose',
  'Environment variables',
  'First import',
  'Updating game constants after a patch',
  'Backup and restore',
  'Logs and health',
  'AODP quotas',
];

const hasWord = (text: string, word: string) =>
  new RegExp(`(?<![A-Za-z0-9_])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`).test(text);

/** Variable names of the architecture.md configuration table, shorthand `_WEST` / `_EAST` expanded. */
function configurationVariables(): string[] {
  const names = new Set<string>();
  for (const line of architecture.section('Configuration (env vars)').split('\n')) {
    if (!line.startsWith('|')) continue;
    const firstCell = line.split('|')[1] ?? '';
    for (const m of firstCell.matchAll(/(?<![A-Za-z0-9_])[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*(?![A-Za-z0-9_])/g)) {
      names.add(m[0]);
    }
    // "`AODP_BASE_URL_EUROPE` / `_WEST` / `_EAST`": the suffixed names share the first name's prefix.
    const full = [...names].find((n) => n.startsWith('AODP_BASE_URL_'));
    for (const m of firstCell.matchAll(/`_([A-Z]+)`/g)) {
      if (full) names.add(full.replace(/_[A-Z]+$/, `_${m[1]}`));
    }
  }
  return [...names];
}

describe('docs/operations.md: headings', () => {
  test('given docs/operations.md, when its ## headings are read, then they are exactly the seven sections, in order', () => {
    const headings = operations
      .text()
      .split('\n')
      .filter((l) => l.startsWith('## '))
      .map((l) => l.slice(3).trim());
    expect(headings).toEqual(SECTIONS);
  });
});

describe('docs/operations.md: compose', () => {
  test('given docs/operations.md, when read, then it contains "docker compose up -d", "START_POSTGRES", "pgdata" and "backups"', () => {
    const text = operations.text();
    for (const term of ['docker compose up -d', 'START_POSTGRES', 'pgdata', 'backups']) {
      expect(text.includes(term)).toBe(true);
    }
  });
});

describe('docs/operations.md: environment variables', () => {
  test('given the ## Environment variables section, when compared with the architecture.md configuration table, then every variable name there appears in it', () => {
    const names = configurationVariables();
    expect(names).toContain('BACKUP_ENABLED');
    expect(names).toContain('BACKUP_DIR');
    expect(names).toContain('AODP_BASE_URL_WEST');
    expect(names).toContain('START_POSTGRES');
    const section = operations.section('Environment variables');
    const missing = names.filter((n) => !hasWord(section, n));
    expect(missing).toEqual([]);
  });
});

describe('docs/operations.md: first import', () => {
  test('given the ## First import section, when read, then it contains "DUMPS_DIR", "ao-bin-dumps", "--if-empty" and "bun importer/index.ts"', () => {
    const section = operations.section('First import');
    for (const term of ['DUMPS_DIR', 'ao-bin-dumps', '--if-empty', 'bun importer/index.ts']) {
      expect(section.includes(term)).toBe(true);
    }
  });
});

describe('docs/operations.md: game constants', () => {
  test('given the ## Updating game constants after a patch section, when read, then it contains "importer/game-constants.json", "importer/city-bonuses.json", "effective_from" and "docs/game-constants.md"', () => {
    const section = operations.section('Updating game constants after a patch');
    for (const term of [
      'importer/game-constants.json',
      'importer/city-bonuses.json',
      'effective_from',
      'docs/game-constants.md',
    ]) {
      expect(section.includes(term)).toBe(true);
    }
  });
});

describe('docs/operations.md: backup and restore', () => {
  test('given the ## Backup and restore section, when read, then it contains "04:00 UTC", "scripts/backup.sh", "scripts/restore.sh", "BACKUP_DIR", "albion-YYYY-MM-DD.dump" and "7"', () => {
    const section = operations.section('Backup and restore');
    for (const term of ['04:00 UTC', 'scripts/backup.sh', 'scripts/restore.sh', 'BACKUP_DIR', 'albion-YYYY-MM-DD.dump']) {
      expect(section.includes(term)).toBe(true);
    }
    expect(hasWord(section, '7')).toBe(true);
  });
});

describe('docs/operations.md: logs and health', () => {
  test('given the ## Logs and health section, when read, then it contains "/health", "/api/health", "lastImportAt", "lastCollectorPassAt" and "staleAfterHours"', () => {
    const section = operations.section('Logs and health');
    for (const term of ['/health', '/api/health', 'lastImportAt', 'lastCollectorPassAt', 'staleAfterHours']) {
      expect(section.includes(term)).toBe(true);
    }
  });
});

describe('docs/operations.md: AODP quotas', () => {
  test('given the ## AODP quotas section, when read, then it contains "180", "300", "AODP_MAX_RPM", "120", "AODP_MAX_PER_5MIN" and "250"', () => {
    const section = operations.section('AODP quotas');
    for (const term of ['180', '300', 'AODP_MAX_RPM', '120', 'AODP_MAX_PER_5MIN', '250']) {
      expect(hasWord(section, term)).toBe(true);
    }
  });
});

describe('docs/operations.md: paths', () => {
  test('given every repo path in backticks in docs/operations.md that starts with scripts/, importer/, docker/ or docs/, when resolved from the repository root, then it exists', () => {
    const paths = [...operations.text().matchAll(/`([^`\n]+)`/g)]
      .map((m) => m[1]!)
      .filter((t) => /^(scripts|importer|docker|docs)\//.test(t))
      .filter((t) => !/[<>*{}]/.test(t));
    expect(paths).toContain('scripts/backup.sh');
    expect(paths).toContain('scripts/restore.sh');
    const missing = paths.filter((p) => !existsSync(join(ROOT, p)));
    expect(missing).toEqual([]);
  });
});

describe('CLAUDE.md', () => {
  test('given CLAUDE.md, when read, then it links docs/operations.md', () => {
    expect(claudeMd.text().includes('](docs/operations.md)')).toBe(true);
  });
});
