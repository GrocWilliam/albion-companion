// #142: the frozen docs checks of earlier stories still pass after the documentation edits. Each one runs in a child
// process, exactly as CI runs it (no server, browser or network).
import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../../..');
const TIMEOUT_MS = 120000;

function runFrozen(command: string[]) {
  const result = spawnSync(command[0]!, command.slice(1), {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
    env: process.env,
  });
  return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

function expectPasses(command: string[]) {
  const { status, output } = runFrozen(command);
  if (status !== 0) {
    throw new Error(`${command.join(' ')} exited with ${status}:\n${output.slice(-4000)}`);
  }
  expect(status).toBe(0);
}

const BUN = process.execPath;

describe('frozen docs checks of earlier stories', () => {
  test('given the updated tests/acceptance/us-2/run.sh, when it runs, then it passes', () => {
    expectPasses(['bash', 'tests/acceptance/us-2/run.sh']);
  });

  test('given the repository, when the us-3 docs test runs, then it passes', () => {
    expectPasses([BUN, 'test', 'tests/acceptance/us-3/docs.test.ts']);
  });

  test('given the repository, when the us-40 docs test runs, then it passes', () => {
    expectPasses([BUN, 'test', 'tests/acceptance/us-40/docs.test.ts']);
  });

  test('given the repository, when the us-81 docs test runs, then it passes', () => {
    expectPasses([BUN, 'test', 'tests/acceptance/us-81/docs.test.ts']);
  });

  test('given the repository, when the us-102 docs test runs, then it passes', () => {
    expectPasses([BUN, 'test', 'tests/acceptance/us-102/docs.test.ts']);
  });

  test('given the repository, when the us-117 docs checks run, then they pass', () => {
    expectPasses(['bash', 'tests/acceptance/us-117/run.sh']);
  });
});
