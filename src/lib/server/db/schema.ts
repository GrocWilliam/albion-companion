// Drizzle schema: every table of docs/architecture.md. Properties are camelCase over snake_case columns.
// Changing it: edit this file, run `make db-generate`, commit the new migration. Never edit a committed migration.
import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export type LocalizedName = { en: string; fr: string | null };
export type SearchNames = { en: string; fr: string };
export type RecipeResource = { item_id: string; count: number };

const tstz = (name: string) => timestamp(name, { withTimezone: true });

export const items = pgTable(
  'items',
  {
    itemId: text('item_id').primaryKey(),
    tier: smallint('tier').notNull(),
    enchantment: smallint('enchantment').notNull().default(0),
    category: text('category'),
    subcategory: text('subcategory'),
    names: jsonb('names').$type<LocalizedName>().notNull(),
    searchNames: jsonb('search_names').$type<SearchNames>().notNull(),
    stats: jsonb('stats').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    check('items_tier_check', sql`${t.tier} between 1 and 8`),
    check('items_enchantment_check', sql`${t.enchantment} between 0 and 4`),
    index('items_tier_idx').on(t.tier),
    index('items_category_idx').on(t.category),
  ],
);

export const recipes = pgTable(
  'recipes',
  {
    itemId: text('item_id')
      .notNull()
      .references(() => items.itemId),
    variant: smallint('variant').notNull(),
    resources: jsonb('resources').$type<RecipeResource[]>().notNull(),
    outputCount: integer('output_count').notNull().default(1),
    craftTime: numeric('craft_time'),
    station: text('station'),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.variant] })],
);

export const locations = pgTable('locations', {
  locationId: text('location_id').primaryKey(),
  names: jsonb('names').$type<LocalizedName>().notNull(),
  isCraftingCity: boolean('is_crafting_city').notNull(),
});

const serverCheck = (name: string, column: AnyPgColumn) => check(name, sql`${column} in ('europe', 'west', 'east')`);
const qualityCheck = (name: string, column: AnyPgColumn) => check(name, sql`${column} between 1 and 5`);

export const priceSnapshots = pgTable(
  'price_snapshots',
  {
    itemId: text('item_id').notNull(),
    locationId: text('location_id').notNull(),
    quality: smallint('quality').notNull(),
    server: text('server').notNull(),
    sellPriceMin: bigint('sell_price_min', { mode: 'number' }),
    sellPriceMinDate: tstz('sell_price_min_date'),
    sellPriceMax: bigint('sell_price_max', { mode: 'number' }),
    sellPriceMaxDate: tstz('sell_price_max_date'),
    buyPriceMin: bigint('buy_price_min', { mode: 'number' }),
    buyPriceMinDate: tstz('buy_price_min_date'),
    buyPriceMax: bigint('buy_price_max', { mode: 'number' }),
    buyPriceMaxDate: tstz('buy_price_max_date'),
    fetchedAt: tstz('fetched_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.locationId, t.quality, t.server, t.fetchedAt] }),
    foreignKey({ columns: [t.itemId], foreignColumns: [items.itemId] }),
    foreignKey({ columns: [t.locationId], foreignColumns: [locations.locationId] }),
    qualityCheck('price_snapshots_quality_check', t.quality),
    serverCheck('price_snapshots_server_check', t.server),
  ],
);

export const priceHistory = pgTable(
  'price_history',
  {
    itemId: text('item_id').notNull(),
    locationId: text('location_id').notNull(),
    quality: smallint('quality').notNull(),
    server: text('server').notNull(),
    ts: tstz('ts').notNull(),
    scale: smallint('scale').notNull(),
    avgPrice: bigint('avg_price', { mode: 'number' }),
    itemCount: bigint('item_count', { mode: 'number' }),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.locationId, t.quality, t.server, t.ts, t.scale] }),
    foreignKey({ columns: [t.itemId], foreignColumns: [items.itemId] }),
    foreignKey({ columns: [t.locationId], foreignColumns: [locations.locationId] }),
    qualityCheck('price_history_quality_check', t.quality),
    serverCheck('price_history_server_check', t.server),
    check('price_history_scale_check', sql`${t.scale} in (1, 6, 24)`),
  ],
);

export const builds = pgTable(
  'builds',
  {
    slug: text('slug').primaryKey(),
    name: text('name').notNull(),
    server: text('server').notNull(),
    slots: jsonb('slots').$type<Record<string, unknown>>().notNull(),
    createdAt: tstz('created_at').notNull().defaultNow(),
  },
  (t) => [serverCheck('builds_server_check', t.server)],
);

export const watchlist = pgTable(
  'watchlist',
  {
    itemId: text('item_id')
      .notNull()
      .references(() => items.itemId),
    locationId: text('location_id')
      .notNull()
      .references(() => locations.locationId),
    priority: text('priority', { enum: ['high', 'normal', 'low'] })
      .notNull()
      .default('normal'),
  },
  (t) => [
    primaryKey({ columns: [t.itemId, t.locationId] }),
    check('watchlist_priority_check', sql`${t.priority} in ('high', 'normal', 'low')`),
  ],
);

export const gameConstants = pgTable(
  'game_constants',
  {
    key: text('key').notNull(),
    value: numeric('value').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    source: text('source'),
  },
  (t) => [primaryKey({ columns: [t.key, t.effectiveFrom] })],
);

// Written only by the collector (the web app reads it).
export const goldPrices = pgTable(
  'gold_prices',
  {
    server: text('server').notNull(),
    ts: tstz('ts').notNull(),
    price: integer('price').notNull(),
  },
  (t) => [primaryKey({ columns: [t.server, t.ts] }), serverCheck('gold_prices_server_check', t.server)],
);

export const dataRuns = pgTable(
  'data_runs',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    kind: text('kind', { enum: ['import', 'collector'] }).notNull(),
    finishedAt: tstz('finished_at').notNull(),
    stats: jsonb('stats').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [check('data_runs_kind_check', sql`${t.kind} in ('import', 'collector')`)],
);
