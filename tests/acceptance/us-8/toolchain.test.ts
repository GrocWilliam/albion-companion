// #8 criterion: given a clean checkout, make test exits 0 (it runs the dev's unit tests under importer/ and src/).
// make test runs in a clean copy of the working tree in a temp folder, so the checkout under test is not modified.
import { afterAll, expect, test } from 'bun:test';
import { cleanCheckout } from '../support/repo.ts';

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

// Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
test.skip(
  'given a clean checkout, when make test runs, then it exits 0',
  async () => {
    const { code } = await checkout.make('test');
    expect(code).toBe(0);
  },
  15 * 60_000,
);
