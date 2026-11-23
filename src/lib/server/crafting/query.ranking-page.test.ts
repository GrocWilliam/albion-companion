import { expect, test } from 'bun:test';
import { parseRankingPageQuery } from './query';

test('defaults and fallbacks', () => {
  const q = parseRankingPageQuery(new URLSearchParams('category=bags&craftCity=Nowhere&sort=foo&offset=-3'));
  expect(q).toMatchObject({ category: 'bags', craftCity: 'Bridgewatch', sort: 'profit', offset: 0, focus: false });
});

test('valid values are kept', () => {
  const q = parseRankingPageQuery(
    new URLSearchParams('craftCity=Martlock&sort=margin&focus=1&sellStrategy=order&offset=20'),
  );
  expect(q).toMatchObject({ craftCity: 'Martlock', sort: 'margin', focus: true, sellStrategy: 'order', offset: 20 });
});
