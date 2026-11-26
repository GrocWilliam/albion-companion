// #155: `bun test tests/e2e/journey-history.e2e.test.ts` after make build passes and reaches nothing outside 127.0.0.1.
// The network side is checked on the file's source: no URL to another host (item icons point at
// render.albiononline.com, so the browser test must block external requests itself).
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../support/repo.ts';

const FILE = 'tests/e2e/journey-history.e2e.test.ts';

describe('tests/e2e/journey-history.e2e.test.ts', () => {
  test('exists and walks the journey through the documented test ids', () => {
    expect(existsSync(join(ROOT, FILE))).toBe(true);
    const src = readFileSync(join(ROOT, FILE), 'utf8');
    for (const id of [
      'market-search-input',
      'market-search-submit',
      'market-result-row',
      'item-name',
      'market-price-row',
      'market-price-age',
      'market-history-chart',
      'market-period-select',
      'market-scale-select',
    ])
      expect(src).toContain(id);
  });

  test('names no host other than 127.0.0.1', () => {
    const src = readFileSync(join(ROOT, FILE), 'utf8');
    const hosts = [...src.matchAll(/https?:\/\/([^/\s'"`:$]+)/g)].map((m) => m[1]);
    expect(hosts.filter((h) => h !== '127.0.0.1')).toEqual([]);
  });

  test('blocks requests to other hosts in the browser', () => {
    const src = readFileSync(join(ROOT, FILE), 'utf8');
    expect(src).toMatch(/\.route\(/);
    expect(src).toMatch(/abort\(/);
  });

  test('passes with bun test', async () => {
    const proc = Bun.spawn(['bun', 'test', '--timeout', '120000', FILE], {
      cwd: ROOT,
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [out, err, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    if (code !== 0) console.log((out + err).slice(-4000));
    expect(code).toBe(0);
    expect(out + err).toMatch(/\b[1-9]\d* pass/);
  }, 300_000);
});
