// #4 criteria on package.json and make test. make test runs in a clean copy of the working tree in a temp folder
// (no node_modules, build, .svelte-kit or .cache), so the checkout under test is never modified.
import { afterAll, expect, test } from 'bun:test';
import { cleanCheckout, listedDependencies } from '../support/repo.ts';

test('package.json lists neither embedded-postgres nor @electric-sql/pglite', () => {
  const deps = listedDependencies();
  expect(deps).not.toContain('embedded-postgres');
  expect(deps).not.toContain('@electric-sql/pglite');
});

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

// Skipped: reran the whole suite on every commit; CI's `test` job runs make test and every run.sh on its own.
test.skip(
  'given a clean checkout, make test exits 0',
  async () => {
    const { code } = await checkout.make('test');
    expect(code).toBe(0);
  },
  15 * 60_000,
);
