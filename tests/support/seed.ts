// The e2e seed: fills a migrated, empty database the way production does (dump import, watchlist, one collector pass
// against the fake AODP), then saves two builds. Needs `make build` (it runs build/collector).
// Independent of the acceptance layer (the dependency goes one way only).
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { eq, inArray, sql } from 'drizzle-orm';
import { runImport } from '../../importer/index.ts';
import { LOCATIONS } from '../../importer/locations.ts';
import { createDb } from '../../src/lib/server/db/index.ts';
import { items, watchlist } from '../../src/lib/server/db/schema.ts';
import { createBuild } from '../../src/lib/server/builds/builds.ts';
import { AODP_FIXTURES, startFakeAodp, type FixtureHistory, type FixturePrice } from './fake-aodp.ts';

const ROOT = resolve(import.meta.dir, '../..');
const DUMPS_DIR = join(ROOT, 'tests', 'fixtures', 'dumps');
export const COLLECTOR_BIN = join(ROOT, 'build', 'collector');

export type SeedResult = {
  itemId: string;
  craftItemId: string;
  intermediateId: string;
  buildSlugs: [string, string];
  category: string;
};

const HOUR = 3_600_000;
const ITEM = 'T4_BAG';
const INTERMEDIATE = 'T4_LEATHER';
const BLACK_MARKET = 'Black Market';
/** AODP's "no data" date: kept as is by the shift. */
const NO_DATE = '0001-01-01T00:00:00';
const PRICE_DATE_FIELDS = [
  'sell_price_min_date',
  'sell_price_max_date',
  'buy_price_min_date',
  'buy_price_max_date',
] as const;

type Gold = { price: number; timestamp: string };

/** An AODP date (no zone = UTC) as epoch ms. */
export const parseAodpDate = (s: string): number => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z');
/** Epoch ms as an AODP date (UTC, no zone, whole seconds). */
export const formatAodpDate = (ms: number): string => new Date(ms).toISOString().slice(0, 19);
const isNoDate = (s: string) => s.startsWith('0001-01-01');
const shift = (s: string, offset: number) => (isNoDate(s) ? s : formatAodpDate(parseAodpDate(s) + offset));

export type AodpFixtures = { prices: FixturePrice[]; history: Record<1 | 6 | 24, FixtureHistory[]>; gold: Gold[] };

export function readAodpFixtures(dir: string): AodpFixtures {
  const read = <T>(file: string): T => JSON.parse(readFileSync(join(dir, file), 'utf8')) as T;
  return {
    prices: read('prices.json'),
    history: { 1: read('history-1.json'), 6: read('history-6.json'), 24: read('history-24.json') },
    gold: read('gold.json'),
  };
}

export function writeAodpFixtures(dir: string, f: AodpFixtures) {
  const write = (file: string, rows: unknown) => writeFileSync(join(dir, file), JSON.stringify(rows, null, 2));
  write('prices.json', f.prices);
  for (const scale of [1, 6, 24] as const) write(`history-${scale}.json`, f.history[scale]);
  write('gold.json', f.gold);
}

export type PriceAddition = { itemIds: string[]; cities: string[] };

/**
 * Steps 3 to 5 of the seed on parsed fixtures (pure: returns new fixtures).
 *
 * Dates: the committed fixtures cannot meet the seed's bounds with a single offset (the prices end on 2026-11-20 at
 * 11:12, T4_BAG sells until 10:07, and gold and history end on 2026-11-19 at 23:00). So the prices are shifted by one
 * offset, chosen so that the seed item's newest non-Black-Market date is now − 1 h (later dates are capped at
 * now − 1 h), and history and gold by another, so that their newest date is now − 1 h. `0001-01-01` dates stay.
 *
 * Black Market rows get every date at now − 30 h (stale). When the seed item has no Black Market buy order there, one is
 * added above its cheapest crafting-city sell order, so the trade routes have a gap to show (the Black Market only buys).
 *
 * Crafting-city rows of the seed item without a buy order get one at 90 % of their sell order (the Forge and the
 * ranking sell to buy orders by default).
 *
 * Then quality-1 rows dated now − 1 h are added for `fresh.itemIds` in `fresh.cities` and, in `capital`, for
 * `capitalIds` when the fixture has no such row.
 */
export function prepareFixtures(
  f: AodpFixtures,
  opts: {
    now: number;
    fresh: PriceAddition;
    capital: string;
    capitalIds: string[];
    prices: (itemId: string) => number;
  },
): AodpFixtures {
  const recent = opts.now - HOUR;
  const stale = opts.now - 30 * HOUR;

  const anchorDates = f.prices
    .filter((r) => r.item_id === ITEM && r.city !== BLACK_MARKET)
    .flatMap((r) => PRICE_DATE_FIELDS.map((k) => r[k]))
    .filter((d) => !isNoDate(d))
    .map(parseAodpDate);
  if (!anchorDates.length) throw new Error(`prices.json has no dated ${ITEM} row outside the Black Market`);
  const priceOffset = recent - Math.max(...anchorDates);
  const shiftPrice = (s: string) =>
    isNoDate(s) ? s : formatAodpDate(Math.min(parseAodpDate(s) + priceOffset, recent));

  const seriesDates = [
    ...Object.values(f.history).flatMap((rows) => rows.flatMap((r) => r.data.map((d) => d.timestamp))),
    ...f.gold.map((g) => g.timestamp),
  ]
    .filter((d) => !isNoDate(d))
    .map(parseAodpDate);
  const seriesOffset = seriesDates.length ? recent - Math.max(...seriesDates) : 0;

  const prices: FixturePrice[] = f.prices.map((r) => {
    const row = { ...r };
    for (const k of PRICE_DATE_FIELDS)
      row[k] = r.city === BLACK_MARKET && !isNoDate(r[k]) ? formatAodpDate(stale) : shiftPrice(r[k]);
    return row;
  });

  // The seed item sells to buy orders (the Forge default): crafting cities without one get one under their sell order.
  const crafting = new Set(LOCATIONS.filter((l) => l.isCraftingCity).map((l) => l.locationId));
  for (const r of prices) {
    if (
      r.item_id === ITEM &&
      r.quality === 1 &&
      crafting.has(r.city) &&
      !(r.buy_price_max > 0) &&
      r.sell_price_min > 0
    ) {
      r.buy_price_max = Math.round(r.sell_price_min * 0.9);
      r.buy_price_max_date = r.sell_price_min_date;
    }
  }

  const bm = prices.find((r) => r.item_id === ITEM && r.city === BLACK_MARKET && r.quality === 1);
  if (bm && !(bm.buy_price_max > 0)) {
    const cheapest = Math.min(
      ...prices
        .filter((r) => r.item_id === ITEM && r.quality === 1 && crafting.has(r.city) && r.sell_price_min > 0)
        .map((r) => r.sell_price_min),
    );
    if (Number.isFinite(cheapest)) {
      bm.buy_price_max = Math.round(cheapest * 1.25);
      bm.buy_price_max_date = formatAodpDate(stale);
    }
  }

  const freshRow = (itemId: string, city: string, index: number): FixturePrice => {
    const sell = opts.prices(itemId) + index * 5;
    const date = formatAodpDate(recent);
    return {
      item_id: itemId,
      city,
      quality: 1,
      sell_price_min: sell,
      sell_price_min_date: date,
      sell_price_max: Math.round(sell * 1.2),
      sell_price_max_date: date,
      buy_price_min: 0,
      buy_price_min_date: NO_DATE,
      buy_price_max: Math.round(sell * 0.8),
      buy_price_max_date: date,
    };
  };
  const has = (itemId: string, city: string) =>
    prices.some((r) => r.item_id === itemId && r.city === city && r.quality === 1);
  for (const itemId of opts.fresh.itemIds) {
    opts.fresh.cities.forEach((city, i) => {
      const at = prices.findIndex((r) => r.item_id === itemId && r.city === city && r.quality === 1);
      if (at >= 0) prices[at] = freshRow(itemId, city, i);
      else prices.push(freshRow(itemId, city, i));
    });
  }
  for (const itemId of opts.capitalIds) if (!has(itemId, opts.capital)) prices.push(freshRow(itemId, opts.capital, 0));

  // The 6 h series ends at now − 1 h too: the shared offset left it 5 h older, so its oldest point fell out of a 24 h
  // window and the chart drew no line.
  const offsetOf = (scale: string) => {
    if (scale !== '6') return seriesOffset;
    const own = f.history[6]
      .flatMap((r) => r.data.map((d) => d.timestamp))
      .filter((d) => !isNoDate(d))
      .map(parseAodpDate);
    return own.length ? recent - Math.max(...own) : seriesOffset;
  };
  const history = Object.fromEntries(
    Object.entries(f.history).map(([scale, rows]) => [
      scale,
      rows.map((r) => ({ ...r, data: r.data.map((d) => ({ ...d, timestamp: shift(d.timestamp, offsetOf(scale)) })) })),
    ]),
  ) as AodpFixtures['history'];
  const gold = f.gold.map((g) => ({ ...g, timestamp: shift(g.timestamp, seriesOffset) }));
  return { prices, history, gold };
}

/** Base quality-1 prices of the craft inputs (silver), cheap enough for a positive T4_BAG profit. */
const BASE_PRICES: Record<string, number> = { T4_CLOTH: 250, T4_LEATHER: 300, T4_HIDE: 80, T3_LEATHER: 100 };
const basePrice = (itemId: string) => BASE_PRICES[itemId] ?? 100;

async function runCollector(databaseUrl: string, aodpUrl: string) {
  const proc = Bun.spawn([COLLECTOR_BIN], {
    cwd: ROOT,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      COLLECTOR_ONCE: '1',
      AODP_SERVERS: 'europe',
      AODP_BASE_URL_EUROPE: aodpUrl,
      AODP_BASE_URL_WEST: aodpUrl,
      AODP_BASE_URL_EAST: aodpUrl,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const timer = setTimeout(() => proc.kill('SIGKILL'), 120_000);
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);
  if (code !== 0) throw new Error(`build/collector exited with ${code}: ${(stdout + stderr).slice(-2000)}`);
}

/**
 * Seeds a migrated, empty database (see `scripts/test-db.ts`) for the e2e tests and returns what they navigate to.
 * Rejects, before touching the database, when build/collector is missing (run `make build`).
 */
export async function seedE2e(databaseUrl: string): Promise<SeedResult> {
  if (!existsSync(COLLECTOR_BIN)) {
    throw new Error(`seedE2e needs build/collector (${COLLECTOR_BIN}): run make build first`);
  }
  const db = createDb(databaseUrl);
  let tmp: string | undefined;
  let fake: ReturnType<typeof startFakeAodp> | undefined;
  try {
    // 1. The dump fixture.
    await runImport({ dumpsDir: DUMPS_DIR, db });

    // 3-5. A dated copy of the AODP fixtures.
    const [leatherRecipe] = await db.execute<{ resources: { item_id: string }[] }>(
      sql`select resources from recipes where item_id = ${INTERMEDIATE} and variant = 0`,
    );
    if (!leatherRecipe) throw new Error(`the dump fixture has no variant-0 recipe of ${INTERMEDIATE}`);
    const craftingCities = LOCATIONS.filter((l) => l.isCraftingCity).map((l) => l.locationId);
    tmp = mkdtempSync(join(tmpdir(), 'e2e-aodp-'));
    cpSync(AODP_FIXTURES, tmp, { recursive: true });
    const fixtures = prepareFixtures(readAodpFixtures(tmp), {
      now: Date.now(),
      fresh: {
        itemIds: ['T4_CLOTH', INTERMEDIATE, ...leatherRecipe.resources.map((r) => r.item_id)],
        cities: craftingCities,
      },
      capital: 'Caerleon',
      capitalIds: ['T5_MAIN_SWORD', ITEM],
      prices: basePrice,
    });
    writeAodpFixtures(tmp, fixtures);

    // 2. Watch every priced item the catalog knows, in all 8 locations (unknown ids would break the foreign keys).
    const pricedIds = [...new Set(fixtures.prices.map((r) => r.item_id))];
    const known = await db.select({ id: items.itemId }).from(items).where(inArray(items.itemId, pricedIds));
    const rows = known.flatMap(({ id }) => LOCATIONS.map((l) => ({ itemId: id, locationId: l.locationId })));
    if (rows.length) await db.insert(watchlist).values(rows).onConflictDoNothing();

    // 6. One collector pass against the fake AODP.
    fake = startFakeAodp({ fixturesDir: tmp });
    await runCollector(databaseUrl, fake.url);

    // 7. Two builds; Beta's head item has no price, so its cost is partial.
    const [head] = await db.execute<{ item_id: string }>(
      sql`select item_id from items where stats->>'slot' = 'head' order by item_id collate "C" limit 1`,
    );
    if (!head) throw new Error('the dump fixture has no head item');
    const base = { mainhand: { itemId: 'T5_MAIN_SWORD', quality: 1 }, bag: { itemId: ITEM, quality: 1 } };
    const slugs: string[] = [];
    for (const body of [
      { name: 'E2E Alpha', slots: base },
      { name: 'E2E Beta', slots: { ...base, head: { itemId: head.item_id, quality: 1 } } },
    ]) {
      const created = await createBuild(db, body, 'europe');
      if (!created.ok) throw new Error(`createBuild(${body.name}) failed: ${created.code}`);
      slugs.push(created.slug);
    }

    const [bag] = await db.select({ category: items.category }).from(items).where(eq(items.itemId, ITEM));
    if (!bag?.category) throw new Error(`${ITEM} has no category`);
    return {
      itemId: ITEM,
      craftItemId: ITEM,
      intermediateId: INTERMEDIATE,
      buildSlugs: [slugs[0], slugs[1]],
      category: bag.category,
    };
  } finally {
    // 8. Clean up.
    fake?.stop();
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    await db.$client.end({ timeout: 5 });
  }
}
