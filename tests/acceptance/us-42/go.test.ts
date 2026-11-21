// #42 criteria: make go runs the limit tests and leaves no database behind; the module files are well formed.
import { afterAll, expect, test } from 'bun:test';
import { acceptsConnections } from '../support/db.ts';
import { cleanCheckout } from '../support/repo.ts';
import { goDirective, goMod, gofmtList, repoHas } from '../support/collector.ts';

const checkout = cleanCheckout();
afterAll(() => checkout.dispose());

test(
  'given a clean checkout, when make go runs, then it exits 0, reports the limit package tests and stops the database it started',
  async () => {
    const { code, output } = await checkout.make('go');
    expect(code).toBe(0);
    expect(output).toMatch(/^ok\s+albion-companion\/collector\/internal\/limit\b/m);
    const url = /postgres(?:ql)?:\/\/\S+/.exec(output)?.[0];
    expect(url).toBeDefined();
    expect(await acceptsConnections(url!)).toBe(false);
  },
  10 * 60_000,
);

test('given the repository, when gofmt -l collector runs, then it prints nothing', () => {
  expect(repoHas('collector/go.mod')).toBe(true);
  const { code, output } = gofmtList('collector');
  expect(code).toBe(0);
  expect(output.trim()).toBe('');
});

test('collector/go.mod declares module albion-companion/collector', () => {
  expect(goMod()).toMatch(/^module\s+albion-companion\/collector\s*$/m);
});

test('collector/go.mod declares a go version not above 1.27 and no toolchain line', () => {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(goDirective());
  expect(m).not.toBeNull();
  const [major, minor, patch] = [Number(m![1]), Number(m![2]), Number(m![3] ?? 0)];
  const notAbove = major < 1 || (major === 1 && (minor < 27 || (minor === 27 && patch === 0)));
  expect(notAbove).toBe(true);
  expect(goMod()).not.toMatch(/^toolchain\s/m);
});

test('collector/go.mod requires github.com/jackc/pgx/v5 and go.sum exists, without vendoring', () => {
  expect(goMod()).toMatch(/github\.com\/jackc\/pgx\/v5\s+v/);
  expect(repoHas('collector/go.sum')).toBe(true);
  expect(repoHas('collector/vendor')).toBe(false);
});
