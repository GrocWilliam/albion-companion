// #110 criterion 3: both afterAll hooks of us-41/migrate.test.ts declare an explicit timeout of at least 30 s and at
// least the time they wait for (the terminate(N) budget inside the hook). Read from the file's source: bun gives
// hooks no other visible timeout.
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../support/repo.ts';

const SOURCE = join(ROOT, 'tests/acceptance/us-41/migrate.test.ts');
const THIRTY_SECONDS = 30_000;

/** The argument texts of every afterAll(...) call in `src`, top-level commas split (nested brackets respected). */
function afterAllCalls(src: string): string[][] {
  const calls: string[][] = [];
  let i = 0;
  while ((i = src.indexOf('afterAll(', i)) !== -1) {
    const open = i + 'afterAll'.length;
    let depth = 0;
    let close = open;
    for (let j = open; j < src.length; j++) {
      if ('([{'.includes(src[j])) depth++;
      else if (')]}'.includes(src[j])) {
        depth--;
        if (depth === 0) {
          close = j;
          break;
        }
      }
    }
    const inner = src.slice(open + 1, close);
    const args: string[] = [];
    let d = 0;
    let start = 0;
    for (let j = 0; j < inner.length; j++) {
      if ('([{'.includes(inner[j])) d++;
      else if (')]}'.includes(inner[j])) d--;
      else if (inner[j] === ',' && d === 0) {
        args.push(inner.slice(start, j));
        start = j + 1;
      }
    }
    args.push(inner.slice(start));
    calls.push(args.map((a) => a.trim()).filter(Boolean));
    i = close;
  }
  return calls;
}

/** A timeout expression in ms: a number literal (30_000) or a product such as 30 * SECONDS (SECONDS = 1000). */
function millis(expr: string): number {
  if (!/^[\w\s*+_().]+$/.test(expr)) throw new Error(`unreadable timeout expression: ${expr}`);
  const value = new Function('SECONDS', 'MINUTES', `return (${expr.replace(/(\d)_(?=\d)/g, '$1')});`)(1000, 60_000);
  if (typeof value !== 'number') throw new Error(`timeout is not a number: ${expr}`);
  return value;
}

describe('us-41 migrate.test.ts afterAll hooks', () => {
  test('given tests/acceptance/us-41/migrate.test.ts, each afterAll hook declares an explicit timeout of at least 30 s and at least the time it waits for', () => {
    const calls = afterAllCalls(readFileSync(SOURCE, 'utf8'));
    expect(calls.length).toBe(2);
    for (const [hook, timeout] of calls) {
      expect(timeout).toBeDefined();
      const declared = millis(timeout);
      const waits = [...hook.matchAll(/terminate\(\s*([\d_]+)\s*\)/g)].map((m) => Number(m[1].replace(/_/g, '')));
      const waitedFor = Math.max(0, ...waits);
      expect(declared).toBeGreaterThanOrEqual(THIRTY_SECONDS);
      expect(declared).toBeGreaterThanOrEqual(waitedFor);
    }
  });
});
