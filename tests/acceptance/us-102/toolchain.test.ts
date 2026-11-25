// #102 criterion: make test passes from a clean checkout (the documentation change must not break it, and make test
// now ends with make load). Runs in a clean copy of the working tree (see support/repo.ts), never in the checkout.
import { afterAll, expect, test } from 'bun:test';
import { cleanCheckout } from '../support/repo.ts';

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

// Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
test.skip(
  'given the repository, when make test runs from a clean checkout, then it exits 0',
  async () => {
    const { code, output } = await checkout.make('test');
    if (code !== 0) console.error(output.slice(-4000));
    expect(code).toBe(0);
  },
  30 * 60_000,
);
