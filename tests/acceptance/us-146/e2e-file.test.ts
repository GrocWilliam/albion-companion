// #146: tests/e2e/a11y.e2e.test.ts covers the crafting pages in both languages and passes on the built app.
import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../support/repo.ts';

const FILE = 'tests/e2e/a11y.e2e.test.ts';

test('tests/e2e/a11y.e2e.test.ts covers /craft and /craft/ranking in en and fr, with runAxe and formatViolations', () => {
  expect(existsSync(join(ROOT, FILE))).toBe(true);
  const src = readFileSync(join(ROOT, FILE), 'utf8');
  expect(src).toContain('seedE2e');
  expect(src).toContain('runAxe');
  expect(src).toContain('formatViolations');
  expect(src).toMatch(/craft\/ranking|ranking/);
  expect(src).toMatch(/\/craft/);
  expect(src).toMatch(/\bfr\b/);
  expect(src).toMatch(/\ben\b/);
  const hosts = [...src.matchAll(/https?:\/\/([^/\s'"`:$]+)/g)].map((m) => m[1]);
  expect(hosts.filter((h) => h !== '127.0.0.1')).toEqual([]);
});

test('bun test tests/e2e passes after make build', async () => {
  const proc = Bun.spawn(['bun', 'test', '--timeout', '180000', './tests/e2e'], {
    cwd: ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  expect(await proc.exited, out + err).toBe(0);
  expect(out + err).toMatch(/\b[1-9]\d* pass/);
}, 900_000);
