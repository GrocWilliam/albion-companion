// #41 criterion on the earlier story it changes: tests/acceptance/us-4/run.sh still exits 0 with the updated table list.
// It runs the whole us-4 suite (its toolchain test runs make test on a clean copy), so the timeout is long.
import { expect, test } from 'bun:test';
import { runScript } from '../support/repo.ts';

// Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
test.skip(
  'given the change, bash tests/acceptance/us-4/run.sh exits 0 (with the updated table list)',
  async () => {
    const { code, output } = await runScript('tests/acceptance/us-4/run.sh');
    if (code !== 0) console.log(`--- us-4 run.sh exited ${code}; last output:\n${output.slice(-4000)}`);
    expect(code).toBe(0);
  },
  40 * 60_000,
);
