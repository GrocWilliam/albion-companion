// #153: the story's own e2e test file exists, uses the seed, stays on 127.0.0.1, covers the six states and passes.
import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../support/repo.ts';

const FILE = 'tests/e2e/states.e2e.test.ts';

test('tests/e2e/states.e2e.test.ts exists, uses seedE2e, runAxe and names the six state ids', () => {
  expect(existsSync(join(ROOT, FILE))).toBe(true);
  const src = readFileSync(join(ROOT, FILE), 'utf8');
  expect(src).toContain('seedE2e');
  expect(src).toContain('runAxe');
  for (const id of ['market-empty', 'market-error', 'craft-empty', 'craft-error', 'compare-empty'])
    expect(src).toContain(id);
  const hosts = [...src.matchAll(/https?:\/\/([^/\s'"`:$]+)/g)].map((m) => m[1]);
  expect(hosts.filter((h) => h !== '127.0.0.1')).toEqual([]);
});

test('bun test tests/e2e/states.e2e.test.ts passes after make build', async () => {
  const proc = Bun.spawn(['bun', 'test', '--timeout', '180000', './' + FILE], {
    cwd: ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  const code = await proc.exited;
  expect(code, out + err).toBe(0);
  expect(out + err).toMatch(/\b[1-9]\d* pass/);
}, 300_000);
