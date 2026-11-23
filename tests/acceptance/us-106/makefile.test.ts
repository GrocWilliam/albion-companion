// #106 criterion 5: the Makefile's load step.
import { expect, test } from 'bun:test';
import { dryRun, indexOfLine } from '../support/ranking-load.ts';

test('given the Makefile, when make -n test runs, then the load step is listed after e2e', () => {
  const lines = dryRun('test');
  const e2e = indexOfLine(lines, /bun test tests\/e2e/);
  const load = indexOfLine(lines, /bun scripts\/load-ranking\.ts/);
  expect(e2e).toBeGreaterThanOrEqual(0);
  expect(load).toBeGreaterThan(e2e);
});

test('given the Makefile, when make -n load runs, then bun scripts/load-ranking.ts runs after the build', () => {
  const lines = dryRun('load');
  const load = indexOfLine(lines, /bun scripts\/load-ranking\.ts/);
  const build = indexOfLine(lines, /vite build/);
  expect(build).toBeGreaterThanOrEqual(0);
  expect(load).toBeGreaterThan(build);
});
