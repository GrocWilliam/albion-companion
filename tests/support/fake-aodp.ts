// A fake AODP server replaying tests/fixtures/aodp/ (or a copy of it), plus helpers to read and edit those fixtures.
// Shared by the e2e seed (tests/support/seed.ts) and the acceptance tests (tests/acceptance/support/aodp.ts re-exports
// it). Independent of the acceptance layer.
import { gzipSync } from 'node:zlib';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dir, '../..');
export const AODP_FIXTURES = join(ROOT, 'tests', 'fixtures', 'aodp');

export type FakeRequest = {
  /** The full request URL as received (base + path + query, still percent-encoded). */
  url: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  at: number;
};

export type FakeAodp = { url: string; requests: FakeRequest[]; stop: () => void };

export type FakeAodpOptions = {
  fixturesDir?: string;
  /** Answer the first n requests with failStatus. */
  failFirst?: number;
  /** Status of the failures (default 429). */
  failStatus?: number;
  /** Gold fixture file name (default gold.json). */
  goldFile?: string;
  /** Ids whose fixture rows are returned by prices and history requests even when they were not requested. */
  extraIds?: string[];
  /** Answer every request of this kind with failStatus (other kinds are served normally). */
  failKind?: RequestKind;
};

export type RequestKind = 'prices' | 'history' | 'gold' | 'other';

const PRICES_OR_HISTORY = /^\/api\/v2\/stats\/(prices|history)\/(.+)\.json$/;

function kindOfPath(path: string): RequestKind {
  if (path === '/api/v2/stats/gold.json') return 'gold';
  const m = PRICES_OR_HISTORY.exec(path);
  return m ? (m[1] as RequestKind) : 'other';
}

function filterRows(rows: Record<string, unknown>[], ids: string[], locations: string[], locKey: string) {
  return rows.filter(
    (r) =>
      (ids.length === 0 || ids.includes(String(r.item_id))) &&
      (locations.length === 0 || locations.includes(String(r[locKey]))),
  );
}

export function startFakeAodp(opts: FakeAodpOptions = {}): FakeAodp {
  const dir = opts.fixturesDir ?? AODP_FIXTURES;
  const failStatus = opts.failStatus ?? 429;
  let failures = opts.failFirst ?? 0;
  const requests: FakeRequest[] = [];
  const load = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, unknown>[];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch(req) {
      const u = new URL(req.url);
      const headers: Record<string, string> = {};
      req.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
      requests.push({
        url: req.url,
        path: u.pathname,
        query: Object.fromEntries(u.searchParams),
        headers,
        at: Date.now(),
      });
      if (opts.failKind && kindOfPath(u.pathname) === opts.failKind)
        return new Response('failure', { status: failStatus });
      if (failures > 0) {
        failures--;
        return new Response('failure', { status: failStatus });
      }
      let body: unknown;
      try {
        const list = (name: string | null) => (name ? name.split(',').filter(Boolean) : []);
        const m = PRICES_OR_HISTORY.exec(u.pathname);
        const ids = (raw: string) => [...decodeURIComponent(raw).split(','), ...(opts.extraIds ?? [])];
        if (u.pathname === '/api/v2/stats/gold.json') body = load(opts.goldFile ?? 'gold.json');
        else if (m && m[1] === 'prices')
          body = filterRows(load('prices.json'), ids(m[2]), list(u.searchParams.get('locations')), 'city');
        else if (m)
          body = filterRows(
            load(`history-${u.searchParams.get('time-scale') ?? '1'}.json`),
            ids(m[2]),
            list(u.searchParams.get('locations')),
            'location',
          );
        else return new Response('not found', { status: 404 });
      } catch {
        return new Response('missing fixture', { status: 500 });
      }
      const json = JSON.stringify(body);
      if ((headers['accept-encoding'] ?? '').includes('gzip'))
        return new Response(gzipSync(json), {
          headers: { 'content-type': 'application/json', 'content-encoding': 'gzip' },
        });
      return new Response(json, { headers: { 'content-type': 'application/json' } });
    },
  });
  return { url: `http://127.0.0.1:${server.port}`, requests, stop: () => void server.stop(true) };
}

export type GoldPoint = { ts: number; price: number };

/** The gold fixture as epoch-ms timestamps (AODP timestamps without a zone are UTC) and prices. */
export function goldFixture(file = 'gold.json'): GoldPoint[] {
  const rows = JSON.parse(readFileSync(join(AODP_FIXTURES, file), 'utf8')) as { price: number; timestamp: string }[];
  return rows.map((r) => ({
    ts: Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(r.timestamp) ? r.timestamp : r.timestamp + 'Z'),
    price: r.price,
  }));
}

/** Requests the fake received for the gold endpoint. */
export function goldRequests(fake: FakeAodp): FakeRequest[] {
  return fake.requests.filter((r) => r.path === '/api/v2/stats/gold.json');
}

// ---- #44: prices and history requests, fixture rows and fixture copies ----

/** What a request asked for: prices, history, gold or anything else. */
export const requestKind = (r: FakeRequest): RequestKind => kindOfPath(r.path);

/** The fake's requests of one kind, in the order received. */
export const requestsOf = (fake: FakeAodp, kind: RequestKind): FakeRequest[] =>
  fake.requests.filter((r) => requestKind(r) === kind);

/** The item ids in the path of a prices or history request ([] for other requests). */
export function requestedIds(r: FakeRequest): string[] {
  const m = PRICES_OR_HISTORY.exec(r.path);
  return m ? decodeURIComponent(m[2]).split(',') : [];
}

/** A comma-separated query parameter as a list ([] when absent). */
export const queryList = (r: FakeRequest, name: string): string[] => (r.query[name] ? r.query[name].split(',') : []);

export type FixturePrice = {
  item_id: string;
  city: string;
  quality: number;
  sell_price_min: number;
  sell_price_min_date: string;
  sell_price_max: number;
  sell_price_max_date: string;
  buy_price_min: number;
  buy_price_min_date: string;
  buy_price_max: number;
  buy_price_max_date: string;
};

export type FixtureHistory = {
  location: string;
  item_id: string;
  quality: number;
  data: { item_count: number; avg_price: number; timestamp: string }[];
};

/** The rows of prices.json (of `dir`, default the committed fixtures). */
export const pricesFixture = (dir = AODP_FIXTURES): FixturePrice[] =>
  JSON.parse(readFileSync(join(dir, 'prices.json'), 'utf8'));

/** The rows of history-<scale>.json. */
export const historyFixture = (scale: 1 | 6 | 24, dir = AODP_FIXTURES): FixtureHistory[] =>
  JSON.parse(readFileSync(join(dir, `history-${scale}.json`), 'utf8'));

/** An AODP date string (no zone = UTC) as epoch ms. */
export const aodpDate = (s: string): number => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z');

/** A new temp directory holding a copy of every AODP fixture (remove it with removeFixtureCopy). */
export function copyFixtures(): string {
  const dir = mkdtempSync(join(tmpdir(), 'acceptance-aodp-'));
  cpSync(AODP_FIXTURES, dir, { recursive: true });
  return dir;
}

/** Sets one field of the prices.json row (item, city, quality) of a fixture copy. */
export function setFixturePrice(
  dir: string,
  itemId: string,
  city: string,
  quality: number,
  field: keyof FixturePrice,
  value: string | number,
) {
  const rows = pricesFixture(dir);
  const row = rows.find((r) => r.item_id === itemId && r.city === city && r.quality === quality);
  if (!row) throw new Error(`prices.json has no row for ${itemId} / ${city} / ${quality}`);
  (row as Record<string, unknown>)[field] = value;
  writeFileSync(join(dir, 'prices.json'), JSON.stringify(rows, null, 2));
}

export const removeFixtureCopy = (dir: string) => rmSync(dir, { recursive: true, force: true });

// ---- #45: request arrival times ----

/** The largest number of requests the fake received within any window of `ms` milliseconds (arrival times). */
export function maxRequestsInWindow(fake: FakeAodp, ms: number): number {
  const at = fake.requests.map((r) => r.at).sort((a, b) => a - b);
  let best = 0;
  for (let i = 0, j = 0; j < at.length; j++) {
    while (at[j] - at[i] >= ms) i++;
    best = Math.max(best, j - i + 1);
  }
  return best;
}

/** The requests (of one kind, or all) whose path names `itemId`, in arrival order. */
export const requestsNaming = (fake: FakeAodp, itemId: string, kind?: RequestKind): FakeRequest[] =>
  fake.requests.filter((r) => (kind === undefined || requestKind(r) === kind) && requestedIds(r).includes(itemId));
