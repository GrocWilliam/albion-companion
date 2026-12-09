// #183 criteria on docs/railway.md and README.md. Documentation only: each test reads the documented text (no server,
// browser, network or Railway account). Variable names are read from the configuration tables of docs/architecture.md
// and docs/operations.md, so a new variable there must be documented on Railway too.
import { describe, expect, test } from 'bun:test';
import { architecture, operations, railway, readme } from '../support/docs.ts';

const HEADINGS = [
  '## Overview',
  '## Create the service',
  '## Settings',
  '## Variables',
  '## Data and volume',
  '## Deploy an update',
  '## Troubleshooting',
];

const VARIABLES_HEADER = '| Variable | Value on Railway | Why |';

// Variables the story names as test-only: the Variables table lists them as "never set".
const TEST_ONLY = ['COLLECTOR_ONCE', 'COLLECTOR_PASSES', 'COLLECTOR_CLOCK_SCALE', 'PRICE_CACHE_SECONDS'];

/** Names in the first cell of the table rows of a document's configuration section (or the whole document). */
function namesIn(lines: string[]): string[] {
  const names = new Set<string>();
  for (const line of lines) {
    if (!line.startsWith('|')) continue;
    const firstCell = line.split('|')[1] ?? '';
    for (const m of firstCell.matchAll(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*\b/g)) {
      names.add(m[0]);
    }
  }
  return [...names];
}

const CONFIG_VARIABLES = [
  ...new Set([
    ...namesIn(architecture.section('Configuration (env vars)').split('\n')),
    ...namesIn(operations.text().split('\n')),
  ]),
];

describe('docs/railway.md sections', () => {
  test('holds the seven ## headings, each once, in the given order', () => {
    const all = railway.text().split('\n').map((l) => l.trim());
    const positions = HEADINGS.map((h) => {
      const hits = all.flatMap((l, i) => (l === h ? [i] : []));
      expect(hits.length).toBe(1);
      return hits[0];
    });
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
  });

  test('every section has concrete content and no placeholder', () => {
    for (const h of HEADINGS) {
      const body = railway.section(h.slice(3));
      expect(body.trim().length, h).toBeGreaterThan(80);
    }
    expect(railway.text()).not.toMatch(/\b(TODO|TBD|FIXME)\b/);
  });
});

describe('docs/railway.md content', () => {
  test('names the health path, the injected port, the Dockerfile and the log command', () => {
    const text = railway.text();
    expect(text).toContain('/health');
    expect(text).toContain('$PORT');
    expect(text).toContain('Dockerfile');
    expect(text).toContain('railway logs');
  });

  test('every variable of the configuration tables is named in backticks', () => {
    expect(CONFIG_VARIABLES.length).toBeGreaterThan(0);
    const text = railway.text();
    const missing = CONFIG_VARIABLES.filter((name) => !text.includes(`\`${name}\``));
    expect(missing).toEqual([]);
  });

  test('the Variables section uses the Variable / Value on Railway / Why table, and marks test-only variables never set', () => {
    const section = railway.section('Variables');
    expect(section).toContain(VARIABLES_HEADER);
    for (const name of TEST_ONLY) {
      const row = section.split('\n').find((l) => l.startsWith('|') && l.includes(`\`${name}\``));
      expect(row, name).toBeDefined();
      expect(row!.toLowerCase(), name).toContain('never set');
    }
  });
});

describe('README.md', () => {
  test('links to docs/railway.md', () => {
    expect(readme.text()).toMatch(/\]\((\.\/)?docs\/railway\.md\)/);
  });
});
