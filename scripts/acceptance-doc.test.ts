// docs/acceptance.md maps each `## Success criteria` bullet of docs/prd.md to a test. `checkAcceptanceDoc` returns
// the problems found (empty = fine); `readFile` reads a repo-relative path and throws when it does not exist.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '..');

export function successCriteria(prd: string): string[] {
  const lines = prd.split('\n');
  const start = lines.findIndex((l) => l.trim() === '## Success criteria');
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).filter((l) => l.startsWith('- ')).map((l) => l.slice(2).trim());
}

type Row = { criterion: string; file: string; name: string };

const stripTicks = (s: string) => s.trim().replace(/^`([\s\S]*)`$/, '$1');

export function parseRows(text: string): Row[] {
  const rows: Row[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map((c) => c.trim());
    if (cells.length < 3 || cells[0] === 'Criterion' || /^:?-+:?$/.test(cells[0])) continue;
    rows.push({ criterion: cells[0], file: stripTicks(cells[1]), name: stripTicks(cells[2]) });
  }
  return rows;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function hasName(file: string, src: string, name: string): boolean {
  const n = esc(name);
  if (file.endsWith('.go')) return new RegExp(`func\\s+${n}\\s*\\(`).test(src);
  if (file.endsWith('.sh')) return new RegExp(`check\\s+(["'])${n}\\1`).test(src);
  return new RegExp(`\\b(?:test|it)(?:\\.\\w+)?\\(\\s*(["'\`])${n}\\1`).test(src);
}

export function checkAcceptanceDoc(
  prdText: string,
  acceptanceText: string,
  readFile: (path: string) => string,
): string[] {
  const problems: string[] = [];
  const rows = parseRows(acceptanceText);
  for (const c of successCriteria(prdText)) {
    const n = rows.filter((r) => r.criterion === c).length;
    if (n === 0) problems.push(`missing row for criterion: ${c}`);
    else if (n > 1) problems.push(`${n} rows for criterion: ${c}`);
  }
  for (const r of rows) {
    let src: string;
    try {
      src = readFile(r.file);
    } catch {
      problems.push(`file not found: ${r.file} (row: ${r.criterion})`);
      continue;
    }
    if (!hasName(r.file, src, r.name)) problems.push(`test name not in ${r.file}: ${r.name}`);
  }
  return problems;
}

const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

// Another test file may import checkAcceptanceDoc from here (inside a running test): registering tests then throws.
const imported = () => {
  try {
    test.skip('', () => {});
    return false;
  } catch {
    return true;
  }
};

if (!imported()) {
  const prd = read('docs/prd.md');
  const doc = read('docs/acceptance.md');
  const missingRow = (c: string) =>
    doc
      .split('\n')
      .filter((l) => !l.includes(c))
      .join('\n');

  test('the repository documents report no problem', () => {
    expect(checkAcceptanceDoc(prd, doc, read)).toEqual([]);
  });

  test('a criterion without a row is reported', () => {
    const c = 'CI fails when `en` and `fr` message files do not have exactly the same keys.';
    expect(checkAcceptanceDoc(prd, missingRow(c), read).join('\n')).toContain(c);
  });

  test('a row whose test name is not in its file is reported', () => {
    const first = parseRows(doc)[0];
    const broken = doc.replace(first.name, 'a test name nobody ever wrote');
    expect(checkAcceptanceDoc(prd, broken, read).join('\n')).toContain('a test name nobody ever wrote');
  });

  test('a row whose file does not exist is reported', () => {
    const first = parseRows(doc)[0];
    expect(checkAcceptanceDoc(prd, doc.replace(first.file, 'nowhere/none.ts'), read).join('\n')).toContain(
      'nowhere/none.ts',
    );
  });
}
