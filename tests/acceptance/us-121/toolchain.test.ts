// #121 criterion: make test passes from a clean checkout (support/repo.ts copies the tree, never the checkout).
import { afterAll, expect, test } from 'bun:test';
import { cleanCheckout } from '../support/repo.ts';

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

test(
  'given the repo, when make test runs, then it passes',
  async () => {
    const { code, output } = await checkout.make('test');
    if (code !== 0) console.error(output.slice(-4000));
    expect(code).toBe(0);
  },
  30 * 60_000,
);
