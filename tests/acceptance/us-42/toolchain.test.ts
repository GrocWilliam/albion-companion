// #42 criterion: given the change, make test exits 0 from a clean checkout.
import { afterAll, expect, test } from 'bun:test';
import { cleanCheckout } from '../support/repo.ts';

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

test(
  'given the change, when make test runs from a clean checkout, then it exits 0',
  async () => {
    const { code } = await checkout.make('test');
    expect(code).toBe(0);
  },
  20 * 60_000,
);
