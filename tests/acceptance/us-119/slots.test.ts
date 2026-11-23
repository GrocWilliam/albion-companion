// #119 criteria: slot, two-handed flag and numeric stats imported on items; item search filtered by slot.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { connect, type Sql } from '../support/db.ts';
import { emptyDb, makeImport } from '../support/importer.ts';
import { buildFields } from '../support/build-fields.ts';
import { ROOT } from '../support/repo.ts';
import { idsOf, searchItems } from '../support/catalog.ts';
import { allStats, countInSlot, idsInSlot, itemsSnapshot, statsOfItem } from '../support/item-slots.ts';

const url = process.env.DATABASE_URL ?? '';
let sql: Sql;

beforeAll(async () => {
  if (!url) throw new Error('DATABASE_URL is not set');
  sql = connect(url);
  await emptyDb(sql);
  const r = await makeImport(url);
  if (r.code !== 0) throw new Error('import failed: ' + r.stderr);
});
afterAll(async () => {
  await sql?.end({ timeout: 5 });
});

describe('typed keys on imported items', () => {
  test('T4_MAIN_SWORD is a one-handed main hand item', async () => {
    const s = await statsOfItem(sql, 'T4_MAIN_SWORD');
    expect(s?.slot).toBe('mainhand');
    expect(s?.twoHanded).toBe(false);
  });
  test('T4_2H_CLAYMORE is a two-handed main hand item', async () => {
    const s = await statsOfItem(sql, 'T4_2H_CLAYMORE');
    expect(s?.slot).toBe('mainhand');
    expect(s?.twoHanded).toBe(true);
  });
  test('T4_HEAD_LEATHER_SET1 is a head item', async () => {
    expect((await statsOfItem(sql, 'T4_HEAD_LEATHER_SET1'))?.slot).toBe('head');
  });
  test('T4_BAG is a bag item', async () => {
    expect((await statsOfItem(sql, 'T4_BAG'))?.slot).toBe('bag');
  });
  // The story also says T4_METALBAR has `values = {}`, but the fixture gives it a raw `weight` ("0.51"), a STAT_FIELDS key:
  // the general criterion (values = numeric STAT_FIELDS keys) wins, see the `stats.values` test below.
  test('T4_METALBAR has no slot and is not two-handed', async () => {
    const s = await statsOfItem(sql, 'T4_METALBAR');
    expect(s).toBeDefined();
    expect('slot' in s!).toBe(false);
    expect(s!.twoHanded).toBe(false);
    expect(typeof s!.values).toBe('object');
  });
  test('slot is only ever one of SLOTS, twoHanded is a boolean and values an object on every item', async () => {
    const { SLOTS } = await buildFields();
    const rows = await allStats(sql);
    expect(rows.length).toBeGreaterThan(0);
    for (const { id, stats } of rows) {
      if ('slot' in stats) expect(SLOTS, id).toContain(stats.slot);
      expect(typeof stats.twoHanded, id).toBe('boolean');
      expect(stats.values && typeof stats.values === 'object' && !Array.isArray(stats.values), id).toBe(true);
    }
  });
});

describe('stats.values', () => {
  test('holds exactly the STAT_FIELDS keys whose raw stat is a finite number, as numbers', async () => {
    const { STAT_FIELDS } = await buildFields();
    let checked = 0;
    for (const { id, stats } of await allStats(sql)) {
      const expected: Record<string, number> = {};
      for (const k of Object.keys(STAT_FIELDS)) {
        const raw = stats[k];
        if (typeof raw === 'string' && raw.trim() !== '' && Number.isFinite(Number(raw))) expected[k] = Number(raw);
      }
      expect(stats.values, id).toEqual(expected);
      checked += Object.keys(expected).length;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

describe('raw strings stay unchanged', () => {
  test('stats.itemvalue is still the raw string (T4_METALBAR "16"), slottype too', async () => {
    expect((await statsOfItem(sql, 'T4_METALBAR'))?.itemvalue).toBe('16');
    expect((await statsOfItem(sql, 'T4_BAG'))?.slottype).toBe('bag');
    for (const { id, stats } of await allStats(sql)) {
      if ('itemvalue' in stats) expect(typeof stats.itemvalue, id).toBe('string');
    }
  });
});

describe('enchanted rows', () => {
  test('T4_MAIN_SWORD@1 values hold the level override, the base row keeps the base value', async () => {
    const base = await statsOfItem(sql, 'T4_MAIN_SWORD');
    const ench = await statsOfItem(sql, 'T4_MAIN_SWORD@1');
    // The fixture overrides itempower at level 1 (raw strings show it).
    expect(ench!.itempower).not.toBe(base!.itempower);
    expect(base!.values.itempower).toBe(Number(base!.itempower));
    expect(ench!.values.itempower).toBe(Number(ench!.itempower));
    expect(ench!.values.itempower).not.toBe(base!.values.itempower);
  });
  test('an enchanted row keeps its slot and the base values it does not override', async () => {
    const base = await statsOfItem(sql, 'T4_MAIN_SWORD');
    const ench = await statsOfItem(sql, 'T4_MAIN_SWORD@1');
    expect(ench!.slot).toBe('mainhand');
    expect(ench!.twoHanded).toBe(false);
    expect(ench!.values.hitpointsmax).toBe(base!.values.hitpointsmax);
  });
});

describe('re-running the import', () => {
  test('leaves the items table (ids and stats) identical', async () => {
    const before = await itemsSnapshot(sql);
    const r = await makeImport(url);
    expect(r.code).toBe(0);
    expect(await itemsSnapshot(sql)).toBe(before);
  });
});

describe('GET /api/items?slot=', () => {
  test('slot=head returns only head items and total counts every head row', async () => {
    const r = await searchItems({ slot: 'head', limit: 100 });
    expect(r.status).toBe(200);
    const heads = new Set(await idsInSlot(sql, 'head'));
    expect(heads.size).toBeGreaterThan(0);
    const ids = idsOf(r);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(heads.has(id), id).toBe(true);
    expect(r.body.total).toBe(await countInSlot(sql, 'head'));
  });
  test('slot=mainhand&tier=4 returns the T4 swords and nothing else', async () => {
    const r = await searchItems({ slot: 'mainhand', tier: 4, limit: 100 });
    expect(r.status).toBe(200);
    const ids = idsOf(r);
    expect(ids).toContain('T4_MAIN_SWORD');
    expect(ids).toContain('T4_2H_CLAYMORE');
    const mains = new Set(await idsInSlot(sql, 'mainhand'));
    for (const i of r.body.items) {
      expect(i.tier, i.id).toBe(4);
      expect(mains.has(i.id), i.id).toBe(true);
    }
  });
  test('slot combines with q', async () => {
    const r = await searchItems({ slot: 'mainhand', q: 'claymore', limit: 100 });
    expect(r.status).toBe(200);
    expect(idsOf(r)).toContain('T4_2H_CLAYMORE');
    expect(idsOf(r)).not.toContain('T4_MAIN_SWORD');
  });
  test('an unknown slot is rejected with invalid_query', async () => {
    const r = await searchItems({ slot: 'hat' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('invalid_query');
    expect(typeof r.body.message).toBe('string');
    expect(r.body.message.length).toBeGreaterThan(0);
  });
});

describe('Dockerfile', () => {
  test('copies src/lib/calc/buildFields.ts', () => {
    const text = readFileSync(join(ROOT, 'Dockerfile'), 'utf8');
    expect(text.split('\n').some((l) => /^\s*COPY\b/i.test(l) && l.includes('src/lib/calc/buildFields.ts'))).toBe(true);
  });
});

describe('docs/dumps.md', () => {
  test('says where slot, twoHanded and values are stored', () => {
    const text = readFileSync(join(ROOT, 'docs/dumps.md'), 'utf8');
    for (const w of ['stats.slot', 'stats.twoHanded', 'stats.values']) expect(text).toContain(w);
  });
});
