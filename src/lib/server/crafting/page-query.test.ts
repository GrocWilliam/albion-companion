import { expect, test } from 'bun:test';
import { parseCraftPageQuery } from './query';

test('invalid parameters fall back to their defaults', () => {
  const q = parseCraftPageQuery(new URLSearchParams('item=T4_BAG&batches=0&craftCity=Nowhere&buy=later&fee=-1'));
  expect(q).toMatchObject({ item: 'T4_BAG', batches: 1, craftCity: 'Bridgewatch', buy: 'instant', fee: undefined });
});

test('valid parameters are kept and cities default to craftCity', () => {
  const q = parseCraftPageQuery(
    new URLSearchParams('craftCity=Martlock&sell=order&focus=1&craft=A,B&sellCity=Black Market'),
  );
  expect(q).toMatchObject({
    craftCity: 'Martlock',
    buyCity: 'Martlock',
    sellCity: 'Black Market',
    sell: 'order',
    focus: true,
  });
  expect(q.choices).toEqual({ A: 'craft', B: 'craft' });
});
