// #106 criteria 3 and 4: bun scripts/load-ranking.ts, passing and failing on the limit.
import { expect, test } from 'bun:test';
import { printedMs, runLoadRanking } from '../support/ranking-load.ts';

test(
  'given a built app, when bun scripts/load-ranking.ts runs, then it exits 0, prints p50 and p95 under 300 ms and leaves nothing running',
  async () => {
    const r = await runLoadRanking({ LOAD_P95_LIMIT_MS: '' });
    if (r.code !== 0) console.error(r.stdout, r.stderr);
    expect(r.code).toBe(0);
    const p50 = printedMs(r.stdout, 'p50');
    const p95 = printedMs(r.stdout, 'p95');
    expect(p50).not.toBeNull();
    expect(p95).not.toBeNull();
    expect(p50!).toBeLessThan(300);
    expect(p95!).toBeLessThan(300);
    expect(r.leftovers).toEqual([]);
  },
  300_000,
);

test(
  'given LOAD_P95_LIMIT_MS=0, when bun scripts/load-ranking.ts runs, then it exits 1 and still prints p50 and p95',
  async () => {
    const r = await runLoadRanking({ LOAD_P95_LIMIT_MS: '0' });
    expect(r.code).toBe(1);
    expect(printedMs(r.stdout, 'p50')).not.toBeNull();
    expect(printedMs(r.stdout, 'p95')).not.toBeNull();
    expect(r.leftovers).toEqual([]);
  },
  300_000,
);
