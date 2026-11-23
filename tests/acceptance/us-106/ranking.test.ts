// #106 criterion 2: the seeded category ranks over HTTP.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { connect, serveTestDb } from '../support/db.ts';
import { makeImport } from '../support/importer.ts';
import { getRanking } from '../support/ranking.ts';
import { seedRanking } from '../support/ranking-load.ts';
import { startApp, type App } from '../../support/app.ts';

let served: Awaited<ReturnType<typeof serveTestDb>>;
let app: App;

beforeAll(async () => {
  served = await serveTestDb();
  if (!served.url) throw new Error('no test database');
  expect((await makeImport(served.url)).code).toBe(0);
  await seedRanking(served.url, 2000, 'ranking_load');
  app = await startApp({ databaseUrl: served.url });
}, 120_000);

afterAll(async () => {
  await app?.stop();
  await served?.terminate(20_000);
  served?.kill();
}, 60_000);

test('given the seeded db, when ranking ranking_load in Martlock with limit 100, then 200, total 2000, 100 items with a profitPerBatch', async () => {
  const r = await getRanking(app.baseUrl, { category: 'ranking_load', craftCity: 'Martlock', limit: 100 });
  expect(r.status).toBe(200);
  expect(r.body.total).toBe(2000);
  expect(r.items).toHaveLength(100);
  expect(r.items.filter((i) => i.profitPerBatch === null || i.profitPerBatch === undefined)).toHaveLength(0);
});
