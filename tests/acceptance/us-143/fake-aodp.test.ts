// #143: the fake AODP moved to tests/support/fake-aodp.ts (tests/acceptance/support/aodp.ts only re-exports it), and
// tests/support + tests/e2e never import tests/acceptance. Reads source files and imports modules; no server.
import { expect, test } from 'bun:test';
import { fakeAodpModules, importedPaths, repoFilesUnder } from '../support/e2e-seed.ts';

test('given the repository, when tests/acceptance/support/aodp.ts is imported, then startFakeAodp and AODP_FIXTURES are the same function and value as those of tests/support/fake-aodp.ts', async () => {
  const { acceptance, shared } = await fakeAodpModules();
  expect(typeof shared.startFakeAodp).toBe('function');
  expect(typeof shared.AODP_FIXTURES).toBe('string');
  expect(acceptance.startFakeAodp).toBe(shared.startFakeAodp);
  expect(acceptance.AODP_FIXTURES).toBe(shared.AODP_FIXTURES);
});

test('given every file under tests/support/ and tests/e2e/, when searched, then none imports a path containing tests/acceptance or ../acceptance', () => {
  const files = [...repoFilesUnder('tests/support'), ...repoFilesUnder('tests/e2e')];
  expect(files).toContain('tests/support/fake-aodp.ts');
  expect(files).toContain('tests/support/seed.ts');
  expect(files).toContain('tests/support/pages.ts');
  const offending = files.flatMap((f) =>
    importedPaths(f)
      .filter((p) => p.includes('tests/acceptance') || p.includes('../acceptance'))
      .map((p) => `${f} imports ${p}`),
  );
  expect(offending).toEqual([]);
});
