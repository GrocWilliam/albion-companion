// #42 criterion: package.json has no new dependency (nothing Go-related goes into it).
import { expect, test } from 'bun:test';
import { listedDependencies } from '../support/repo.ts';
import { baseDependencies } from '../support/collector.ts';

test('package.json has no new dependency', () => {
  const now = listedDependencies();
  expect(now.filter((d) => /pgx|^go(lang)?$|collector/i.test(d))).toEqual([]);
  const before = baseDependencies();
  if (before) expect(now.filter((d) => !before.includes(d))).toEqual([]);
});
