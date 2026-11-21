// #42 criteria: make build produces build/collector; without collector/go.mod it does not.
import { afterAll, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanCheckout } from '../support/repo.ts';
import { isExecutableFile } from '../support/collector.ts';

const withModule = cleanCheckout();
const withoutModule = cleanCheckout();
afterAll(() => {
  withModule.dispose();
  withoutModule.dispose();
});

test(
  'given a clean checkout, when make build runs, then it exits 0 and build/collector is an executable file',
  async () => {
    const { code } = await withModule.make('build');
    expect(code).toBe(0);
    expect(isExecutableFile(join(withModule.dir, 'build', 'collector'))).toBe(true);
  },
  10 * 60_000,
);

test(
  'given a clean checkout copy with collector/go.mod deleted, when make build runs, then it exits 0 and no build/collector is produced',
  async () => {
    withoutModule.remove('collector/go.mod');
    const { code } = await withoutModule.make('build');
    expect(code).toBe(0);
    expect(existsSync(join(withoutModule.dir, 'build', 'collector'))).toBe(false);
  },
  10 * 60_000,
);
