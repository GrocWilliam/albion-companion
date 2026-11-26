// #150: the story's e2e file exists and passes on the built app (its own seed and browser: takes minutes).
import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../support/repo.ts';

const FILE = 'tests/e2e/motion.e2e.test.ts';

test('tests/e2e/motion.e2e.test.ts exists', () => {
  expect(existsSync(join(ROOT, FILE))).toBe(true);
});

test('bun test tests/e2e/motion.e2e.test.ts passes after make build', async () => {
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
