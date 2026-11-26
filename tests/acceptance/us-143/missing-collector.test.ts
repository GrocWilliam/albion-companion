// #143: seedE2e without build/collector. The seed runs in a clean copy of the working tree that has no build/ folder
// (its node_modules linked to the repository's), on its own fresh migrated database, so the real build is untouched.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { checkoutWithoutCollector, removeSeedTmp, runSeed, startTestDb, type SeedRun, type TestDb } from '../support/e2e-seed.ts';

let db: TestDb | undefined;
let checkout: ReturnType<typeof checkoutWithoutCollector> | undefined;
let run: SeedRun | undefined;

beforeAll(async () => {
  db = await startTestDb();
  checkout = checkoutWithoutCollector();
  run = await runSeed(db.url, checkout.dir);
}, 300_000);

afterAll(async () => {
  await db?.stop();
  checkout?.dispose();
  if (run) removeSeedTmp(run);
}, 60_000);

test('given build/collector is missing, when seedE2e(url) is called, then it rejects with a message naming build/collector and make build', () => {
  expect(checkout!.has('build/collector')).toBe(false);
  expect(run!.result).toBeNull();
  expect(run!.error).toContain('build/collector');
  expect(run!.error).toContain('make build');
});
