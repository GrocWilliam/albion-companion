// #106 criterion 6: make test (including the load step) passes from a clean checkout.
import { afterAll, expect, test } from 'bun:test';
import { cleanCheckout } from '../support/repo.ts';

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

// Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
test.skip(
  'given the change, when make test runs from a clean checkout, then it exits 0',
  async () => {
    const { code, output } = await checkout.make('test');
    if (code !== 0) console.error(output);
    expect(code).toBe(0);
  },
  20 * 60_000,
);
