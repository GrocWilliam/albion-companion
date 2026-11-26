// #157: docs/acceptance.md maps every success criterion of docs/prd.md to a test; scripts/acceptance-doc.test.ts checks it.
import { describe, expect, test } from 'bun:test';
import {
  acceptanceRows, checkDoc, fileExists, nameInFile, reportsNothing, rowFor, successCriteria, type Row,
} from '../support/acceptance-doc.ts';
import { claudeMd } from '../support/docs.ts';
import { readRepoFile } from '../support/repo.ts';

const I18N_CRITERION = 'CI fails when `en` and `fr` message files do not have exactly the same keys.';
const firstCells = (): string[] => acceptanceRows().map((r) => r.criterion);

describe('docs/acceptance.md', () => {
  test('each success criterion of docs/prd.md is the first cell of exactly one row', () => {
    const criteria = successCriteria();
    expect(criteria.length).toBeGreaterThanOrEqual(11);
    expect(criteria).toContain(I18N_CRITERION);
    const cells = firstCells();
    for (const c of criteria) expect(cells.filter((cell) => cell === c)).toHaveLength(1);
  });

  test('the table has the header | Criterion | Test file | Test name |', () => {
    const header = readRepoFile('docs/acceptance.md')
      .split('\n')
      .find((l) => l.trim().startsWith('|'));
    expect(header?.split('|').map((c) => c.trim()).filter(Boolean)).toEqual(['Criterion', 'Test file', 'Test name']);
  });

  test('each row names an existing file holding its test name', () => {
    const rows = acceptanceRows();
    expect(rows.length).toBeGreaterThanOrEqual(11);
    for (const r of rows) {
      expect(fileExists(r.file), `${r.file} exists`).toBe(true);
      expect(nameInFile(r.file, r.name), `"${r.name}" in ${r.file}`).toBe(true);
    }
  });

  test('the two new criteria are covered by tests/e2e/criteria.e2e.test.ts', () => {
    const rows = acceptanceRows();
    for (const start of ['Given AODP unavailable', 'Switching EN → FR on any page']) {
      const r = rowFor(rows, start) as Row;
      expect(r, start).toBeDefined();
      expect(r.file).toBe('tests/e2e/criteria.e2e.test.ts');
    }
  });

  test('CLAUDE.md links docs/acceptance.md', () => {
    expect(claudeMd.text()).toContain('docs/acceptance.md');
  });

  test('make unit runs scripts, where scripts/acceptance-doc.test.ts lives', () => {
    const unit = /^unit:[\s\S]*?\n\t(.*bun test.*)$/m.exec(readRepoFile('Makefile'));
    expect(unit?.[1]).toMatch(/\bscripts\b/);
    expect(fileExists('scripts/acceptance-doc.test.ts')).toBe(true);
  });
});

describe('checkAcceptanceDoc(prdText, acceptanceText, readFile)', () => {
  const prd = () => readRepoFile('docs/prd.md');
  const acceptance = () => readRepoFile('docs/acceptance.md');

  test('reports nothing for the repository documents', async () => {
    const r = await checkDoc(prd(), acceptance());
    expect(r.error).toBe('');
    expect(reportsNothing(r.json), r.json).toBe(true);
  }, 60_000);

  test('reports the criterion whose row is missing', async () => {
    const without = acceptance()
      .split('\n')
      .filter((l) => !l.includes(I18N_CRITERION))
      .join('\n');
    expect(without).not.toBe(acceptance());
    const r = await checkDoc(prd(), without);
    expect(r.error).toBe('');
    expect(reportsNothing(r.json)).toBe(false);
    expect(r.json).toContain('en');
    expect(r.json).toContain('message files do not have exactly the same keys');
  }, 60_000);

  test('reports a row whose test name is not in its file', async () => {
    const rows = acceptanceRows();
    const target = rows[0];
    const broken = acceptance()
      .split('\n')
      .map((l) => (l.includes(target.criterion) ? l.replace(target.name, 'a test name nobody ever wrote') : l))
      .join('\n');
    expect(broken).not.toBe(acceptance());
    const r = await checkDoc(prd(), broken);
    expect(r.error).toBe('');
    expect(reportsNothing(r.json)).toBe(false);
    expect(r.json).toContain('a test name nobody ever wrote');
  }, 60_000);
});

test('bun test scripts/acceptance-doc.test.ts passes', async () => {
  const proc = Bun.spawn(['bun', 'test', 'scripts/acceptance-doc.test.ts'], { stdout: 'pipe', stderr: 'pipe' });
  const [o, e, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  if (code !== 0) console.log((o + e).slice(-3000));
  expect(code).toBe(0);
  expect(o + e).toMatch(/\b[1-9]\d* pass/);
}, 120_000);
