// #102 criterion: the frozen acceptance tests us-3, us-40, us-81 and us-87 still pass unchanged.
// Each frozen run.sh runs in the working tree (as the forge runs it); the run can take minutes, so every test has a
// long timeout.
import { describe, expect, test } from 'bun:test';
import { runScript } from '../support/repo.ts';

const MINUTES = 60_000;

describe('frozen acceptance tests', () => {
  for (const story of ['us-3', 'us-40', 'us-81', 'us-87']) {
    // Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
    test.skip(
      `given the repository, when the frozen ${story} acceptance tests run, then they pass`,
      async () => {
        const { code, output } = await runScript(`tests/acceptance/${story}/run.sh`);
        if (code !== 0) console.error(output.slice(-4000));
        expect(code).toBe(0);
      },
      40 * MINUTES,
    );
  }
});
