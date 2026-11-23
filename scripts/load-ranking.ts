// Load test of GET /api/craft/ranking on a 2,000-item category: `bun scripts/load-ranking.ts` (make load).
// Exits 1 when p95 reaches LOAD_P95_LIMIT_MS (default 300), a request is not 200 or the build is missing.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createDb } from '../src/lib/server/db';
import { runImport } from '../importer/index';
import { startApp } from '../tests/support/app';
import { seedRanking } from './seed-ranking';
import { removalsDone, startTestDb, type TestDb } from './test-db';

const REQUESTS = 50;
const root = join(import.meta.dir, '..');

export function percentile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

async function main(): Promise<number> {
  const raw = process.env.LOAD_P95_LIMIT_MS;
  const limit = raw === undefined || raw === '' ? 300 : Number(raw);
  if (!Number.isFinite(limit)) throw new Error('LOAD_P95_LIMIT_MS must be a number');
  if (!existsSync(join(root, 'build/index.js'))) throw new Error('build/index.js is missing: run make build first');
  let testDb: TestDb | undefined;
  let app: Awaited<ReturnType<typeof startApp>> | undefined;
  try {
    testDb = await startTestDb();
    const db = createDb(testDb.url);
    try {
      await runImport({ dumpsDir: join(root, 'tests/fixtures/dumps'), db });
    } finally {
      await db.$client.end();
    }
    await seedRanking(testDb.url, { count: 2000, category: 'ranking_load' });
    process.env.PRICE_CACHE_SECONDS = '120'; // the default cache whatever the caller's env says: a miss costs ~250 ms
    app = await startApp({ databaseUrl: testDb.url });
    const url = `${app.baseUrl}/api/craft/ranking?category=ranking_load&craftCity=Martlock`;
    const get = async () => {
      const start = performance.now();
      const res = await fetch(url);
      await res.arrayBuffer();
      if (res.status !== 200) throw new Error(`GET /api/craft/ranking answered ${res.status}`);
      return performance.now() - start;
    };
    await get();
    const times: number[] = [];
    for (let i = 0; i < REQUESTS; i++) times.push(await get());
    times.sort((a, b) => a - b);
    const p50 = percentile(times, 50);
    const p95 = percentile(times, 95);
    console.log(`p50: ${p50.toFixed(1)} ms`);
    console.log(`p95: ${p95.toFixed(1)} ms`);
    return p95 >= limit ? 1 : 0;
  } finally {
    await app?.stop();
    await testDb?.stop();
    const keepAlive = setInterval(() => {}, 100); // the unref'd rm child alone would let bun exit 0 mid-await
    await removalsDone();
    clearInterval(keepAlive);
  }
}

if (import.meta.main) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error(`load-ranking: ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    },
  );
}
