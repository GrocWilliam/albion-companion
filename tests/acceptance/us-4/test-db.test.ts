// #4 criterion on `bun scripts/test-db.ts serve`.
import { afterAll, expect, test } from 'bun:test';
import { acceptsConnections, serveTestDb, type ServedDb } from '../support/db.ts';

let served: ServedDb | undefined;
afterAll(() => served?.kill());

test(
  'bun scripts/test-db.ts serve prints DATABASE_URL=postgres://… first, that URL accepts connections, and SIGTERM stops it within 10 s',
  async () => {
    served = await serveTestDb();
    expect(served.firstLine).toMatch(/^DATABASE_URL=postgres:\/\//);
    expect(await acceptsConnections(served.url)).toBe(true);
    const code = await served.terminate(10_000);
    expect(code).not.toBeNull();
  },
  120_000,
);
