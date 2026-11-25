// #7 criterion: given a clean checkout, make test exits 0, including make e2e (run last, after a build).
import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { cleanCheckout, ROOT } from '../support/repo.ts';

describe('make e2e', () => {
  test('the Makefile has an e2e target that make test runs last, and the e2e harness and a language switch e2e test exist', async () => {
    const dry = Bun.spawnSync(['make', '-n', 'test'], { cwd: ROOT });
    const lines = dry.stdout.toString().split('\n').filter(Boolean);
    expect(dry.exitCode).toBe(0);
    expect(lines.some((l) => /e2e/.test(l))).toBe(true);
    // e2e runs last, except for the load step (#106) that follows it
    const tail = /load-ranking/.test(lines[lines.length - 1]) ? lines.slice(0, -1) : lines;
    expect(/e2e/.test(tail[tail.length - 1])).toBe(true);
    expect(existsSync(`${ROOT}/tests/support/browser.ts`)).toBe(true);
    expect(existsSync(`${ROOT}/tests/support/app.ts`)).toBe(true);
    const e2e = new Bun.Glob('tests/e2e/*.e2e.test.ts');
    expect([...e2e.scanSync({ cwd: ROOT })].length).toBeGreaterThan(0);
  });
});

describe('make test on a clean checkout', () => {
  const checkout = cleanCheckout();
  afterAll(() => checkout.dispose());
  // Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
  test.skip('exits 0', async () => {
    expect((await checkout.make('test')).code).toBe(0);
  }, 20 * 60_000);
});
