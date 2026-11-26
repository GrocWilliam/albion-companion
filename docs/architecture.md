# Albion Companion — Architecture

## Stack

| Component | Choice | Why |
| --- | --- | --- |
| Web app | SvelteKit 2 + Svelte 5, TypeScript strict, built with `@sveltejs/adapter-node`, run by Bun | adapter-node is maintained; Bun runs its output |
| Importer | TypeScript script run by Bun (`bun run importer/index.ts`) | Shares the Drizzle schema |
| Collector | Go from the CI image (`go` directive in `collector/go.mod`), `pgx/v5`, plain SQL, `log/slog` JSON logs | Separate process: web restarts never interrupt collection |
| Database | PostgreSQL 16 | |
| ORM | Drizzle ORM + drizzle-kit (versioned SQL migrations in `drizzle/`) | Single source of truth for the schema |
| DB client | postgres.js via drizzle-orm/postgres-js | Same client under Node (vite dev) and Bun |
| Validation | Zod | Every API input |
| Styling | Tailwind CSS (only styling system) | Tokens in the Tailwind theme, see `docs/ui.md` |
| Charts | Own SVG component `src/lib/ui/LineChart.svelte` | No chart library |
| i18n | Paraglide JS (inlang), locales `en`, `fr` | Typed messages, locale-prefixed routing |
| Tests | `bun test` (unit/integration `*.test.ts` next to the code; e2e `tests/e2e/*.e2e.test.ts`); `go test` for the collector | |
| Test database | PostgreSQL 16 from the CI image, started with initdb + pg_ctl | Real Postgres without root or Docker; used by TS and Go tests |

Dependencies are installed with npm (`package-lock.json`); scripts run with Bun.

No Python. No Docker in tests. Bun, Go and the PostgreSQL 16 server binaries come from the CI image; `make test` installs none of them.

## Shape and layout

Three processes share one Postgres database: the web app, the collector, the importer.

```
src/
  routes/[lang=lang]/...      pages, locale-prefixed
  routes/api/...              JSON endpoints (+server.ts), locale-neutral
  routes/health/+server.ts    GET /health
  routes/api/health/+server.ts  GET /api/health (data freshness)
src/params/lang.ts             route matcher en|fr
src/params/slug.ts             route matcher: 8 characters [A-Za-z0-9]
src/lib/server/config.ts       env vars parsed by Zod (never $env/* in lib/server, so Bun can import it)
  lib/server/db/schema.ts     Drizzle schema (all tables)
  lib/server/db/index.ts      db client
  lib/server/<module>/        server-side queries per module (shell, catalog, market, crafting)
  lib/server/crafting/        constants.ts (getGameConstants), data.ts (loadCraftData), evaluate.ts (evaluateCraftRequest), query.ts (zod)
  lib/server/crafting/ranking.ts  rankCrafts: a category's recipes evaluated with evaluateCraft on one shared CraftData (loadCraftDataMany), cached
  lib/server/builds/          query.ts (zod), builds.ts (createBuild, getBuild, getBuilds, loadBuildItems), sheet.ts (getBuildSheet)
  lib/server/market/gaps.ts    getPriceGaps: cheapest instant buy (crafting cities) vs best instant sell (all 8 locations), margin after tax, cached
  lib/server/shell/constants.ts  getGameConstants (crafting/constants.ts re-exports it), getConstantsVersion
  lib/server/cache.ts         in-process TTL cache (price responses)
  lib/server/rate-limit.ts    in-process per-key rate limiter (write routes and actions)
  lib/server/request.ts       serverFrom(cookies): server cookie, then DEFAULT_SERVER
  lib/calc/                   pure modules: craft.ts (evaluateCraft), itemPower.ts (no network, no db, no clock: "now" is an input)
  lib/calc/build.ts           buildItemPower, buildStats, buildCost, compareBuilds (pure)
  lib/calc/buildFields.ts     SLOTS, GEAR_SLOTS, THEMES, STAT_FIELDS (pure data, shared with the importer)
importer/game-constants.json, importer/city-bonuses.json   game constants and city crafting bonuses (checked on the wiki)
docs/game-constants.md        every constant: meaning, unit, formula, source
  lib/ui/                     shared components (docs/ui.md), LineChart.svelte + pure chart.ts
src/lib/ui/ornaments/         original inline SVG ornaments (CC0, aria-hidden); no game artwork
src/lib/ui/color-pairs.ts     pure extractor of text/background token pairs from component sources (contrast test)
src/lib/text.ts                normalizeSearch (shared by importer and search)
src/lib/age.ts                 ageOf, isStale (pure)
src/lib/buildLabels.ts         statLabel, themeLabel (Paraglide, static map)
src/lib/buildEditorUrl.ts      Armory editor URLs: editorHref and state changes (pure)
src/lib/savedBuilds.ts         saved build slugs in localStorage (ac.savedBuilds, max 20)
messages/en.json, fr.json     Paraglide messages
importer/                     dump importer (Bun)
collector/                    Go module: cmd/collector, internal/limit (clock, limiter, backoff), internal/aodp (client, batching, retry), internal/store (SQL), internal/pass (priorities, pass loop, retention)
drizzle/                      generated migrations
docs/dumps.md                 dump fields the importer reads
docs/operations.md            production runbook; docs/acceptance.md: success criteria → covering tests
tests/fixtures/dumps/         trimmed dump sample
tests/fixtures/aodp/          recorded AODP responses
tests/support/                app and browser helpers for e2e
tests/support/                app, browser, fake AODP, e2e seed (seedE2e), axe, keyboard and motion helpers
tests/e2e/                    Playwright e2e (playwright-core from $PLAYWRIGHT_DIR)
tests/acceptance/support/     shared acceptance helpers (not frozen; may re-export tests/support)
tests/acceptance/<story>/run.sh   acceptance tests (forge)
scripts/                      check-i18n.ts, test-db.ts (test Postgres via initdb + pg_ctl), go-checks.sh, seed-ranking.ts + load-ranking.ts (ranking load test)
  scripts/backup.sh, scripts/restore.sh   one pg_dump -Fc run (keeps 7) / pg_restore into $DATABASE_URL
Dockerfile, docker/entrypoint.sh
docker-compose.yml            production only, not used by the forge
```

## Module map (build order)

| id | Responsibility | Depends on |
| --- | --- | --- |
| `shell` | Layout, theme, i18n, home, about, health | none |
| `catalog` | Importer, items/recipes/locations, item search and sheet | shell |
| `market` | Collector, prices, history, watchlist, gold, city comparison | catalog |
| `crafting` | Pure craft calculator, game constants, chain, shopping list, ranking | catalog, market |
| `builds` | Build editor, stats, IP, comparison, cost, sharing | catalog, market |

## Dependency rules

- Pure modules in `src/lib/calc/` import nothing from `lib/server`, no `fetch`, no db. They receive data, return results.
- Only `market` (collector) writes prices; the web app reads them. The collector is the only writer of `price_snapshots`, `price_history` and `gold_prices`. The web app writes only `builds` and `watchlist`. Only the importer writes `items`, `recipes`, `locations`; `game_constants` is loaded by the importer from `importer/game-constants.json` and `importer/city-bonuses.json`, on every run.
- Pages call `lib/server/<module>` through `+page.server.ts` (loads and form actions); no SQL in routes.
- The Go collector uses plain SQL on tables owned by the Drizzle schema. Any schema change touching collector tables updates the collector's SQL in the same change, covered by a Go integration test against a test Postgres from `scripts/test-db.ts`.
- `lib/server/<module>` functions take the db client as their first parameter; only routes and CLIs import `lib/server/db/index.ts`.
- `lib/ui`, `lib/text.ts` and `lib/calc` never import `lib/server`.
- `tests/support` and `tests/e2e` never import `tests/acceptance/`.
- Accessibility checks use `axe-core` (dev dependency) injected through `playwright-core`; violations are fixed in components, never disabled.
- Every colour pair used in components must be listed in `src/lib/ui/contrast-pairs.ts`; the contrast test extracts the pairs from the sources.
- Every `transition-*`/`animate-*` utility has its `motion-reduce:` counterpart.
- Non-native popups (e.g. SlotSearch) close on Escape and return focus to their trigger.
- Pages load data by calling `lib/server/<module>`, not by fetching `/api`, except where a spec says so. Exception: the item sheet's history chart fetches `/api/prices/history` client-side after render.
- Other modules add watched items through `updateWatchlist` or `watchMissing` in `lib/server/market/watchlist.ts`, never by writing `watchlist` themselves.
- The collector only talks to AODP through `internal/aodp`, and every request waits on the shared `internal/limit` limiter (all servers together).
- `lib/calc` may import only other pure `src/lib` files (`age.ts`, `text.ts`); it never reads the clock or hard-codes a numeric game constant: values come from `game_constants` through its `data` argument. Single exception: the item power formula in `itemPower.ts` (300 + 100 × tier + 100 × enchantment + quality bonus 0/20/40/60/100), documented with its wiki source in `docs/game-constants.md`.
- `lib/server/crafting` reads prices only through `lib/server/market/prices.ts` and recipes and items through its own queries on catalog tables; it adds watched items only through `watchMissing`/`updateWatchlist` in `lib/server/market/watchlist.ts`.
- Pages never fetch `/api/craft/evaluate`; `/<lang>/craft` calls `evaluateCraftRequest` from `+page.server.ts`.
- Item power, build stats, build cost and build comparisons come only from `lib/calc/itemPower.ts` and `lib/calc/build.ts`; `lib/server/builds` reads prices only through `lib/server/market/prices.ts` and items through its own queries on `items`.
- Slots and stat fields are defined only in `lib/calc/buildFields.ts`, matching `docs/dumps.md`.
- Builds are immutable: `builds` rows are only inserted (`createBuild`), never updated or deleted.
- `game_constants` is read only through `getGameConstants` in `lib/server/shell/constants.ts` (`crafting/constants.ts` re-exports it); `market` and `crafting` both use it.
- Every craft profit, including the ranking, comes from `evaluateCraft`; no other module computes a craft profit.
- Test scripts (`scripts/seed-ranking.ts`) may write any table of a throwaway test database; the writer rules above apply to the app, collector and importer.

## Data model

| Table | Content | Key |
| --- | --- | --- |
| items | item_id (text), tier (int 1–8), enchantment (int 0–4), category, subcategory, names (jsonb `{en, fr|null}`), search_names (jsonb `{en, fr}`, normalized lowercase without accents, fr falling back to en), stats (jsonb: raw dump attributes as strings, plus `slot` (one of 10 slots), `twoHanded` (bool), `values` (`{field: number}`, fields of `buildFields.ts`)) | item_id |
| recipes | item_id, variant (int), resources (jsonb `[{item_id, count}]`), output_count, craft_time, station | item_id + variant |
| locations | location_id (AODP name, e.g. `Martlock`), names (jsonb), is_crafting_city (bool) | location_id |
| price_snapshots | sell_price_min/max, buy_price_min/max and their dates (null = no data), item_id, location_id, quality (1–5), server, fetched_at (pass start) | item_id, location_id, quality, server, fetched_at |
| price_history | avg_price, item_count, ts, scale (1, 6, 24 hours) | item_id, location_id, quality, server, ts, scale |
| gold_prices | server, ts, price (int) | server, ts |
| builds | slug (8 characters [A-Za-z0-9]), name (1–60), server, slots (jsonb `{<slot>: {itemId, quality}}`), created_at | slug |
| watchlist | item_id, location_id, priority (`high`/`normal`/`low`) | item_id, location_id |
| game_constants | key, value (numeric), effective_from (date), source (wiki url or "default"); keys listed in docs/game-constants.md, plus city bonuses `city_bonus:<locationId>:<category or subcategory>` = 1. The value in force for a key is the row with the latest effective_from ≤ today | key, effective_from |
| data_runs | kind (`import`/`collector`), finished_at, stats (jsonb; collector: `{requests, snapshots, history, gold, skippedBatches}`) | id |

Every price/watchlist/recipe `item_id` and `location_id` is a foreign key. Enum-like text columns (`server`, `priority`, `kind`, `scale`, `quality`) have CHECK constraints. Enchanted variants are their own `items` rows (`T5_MAIN_SWORD@2`).

Locations are seeded by the importer: Bridgewatch, Caerleon, Fort Sterling, Lymhurst, Martlock, Thetford, Brecilien (crafting cities) and Black Market (not a crafting city). The collector reads them from `locations`.

Item value (station fee): `items.stats.itemvalue` from the dumps, else Σ count × item value of the variant-0 recipe resources, recursively; unknown → fee 0 with a `station_fee_unknown` warning. Crafting uses quality 1 prices and recipe variant 0.

Snapshots are written only when the four price dates differ from the latest row of the same key. Retention (collector, daily after 03:00 UTC): snapshots older than 14 days are thinned to the last per key and hour; older than 12 months are deleted. History and gold are upserted.

## Interfaces

- JSON endpoints under `/api`, as listed in `docs/prd.md`'s modules; inputs validated by Zod.
- Errors: status 400 (validation), 404 (unknown id/slug), 429 (rate limit), 500; body `{ "code": "<snake_case>", "message": "<English text>" }`. The UI translates `code`.
- Lists paginate with `limit` (default 20, max 100) and `offset`, and return `{ "items": [...], "total": n }`.
- Item endpoints take `lang` (`en`|`fr`, default `en`).
- Market endpoints: `GET /api/prices`, `GET /api/prices/history`, `GET /api/gold`, `GET`/`PUT /api/watchlist`. `server` defaults to the `server` cookie, then `DEFAULT_SERVER`.
- Crafting: `POST /api/craft/evaluate` (body = CraftInput without `now`, optional `server`) → `CraftResult`; 400 `invalid_body`/`recipe_cycle`, 404 `recipe_not_found`, 429 `rate_limited` (30/min per IP), 500 `constants_missing`. Not cached. Results never contain the request time, so identical inputs and data give identical bodies.
- `GET /api/items` accepts `craftable=1` (items with a recipe) and `slot=<slot>` (items whose `stats.slot` matches).
- Builds: `POST /api/builds` `{name, server, slots}` → 201 `{slug}`; 400 `invalid_body`/`unknown_item`/`slot_mismatch`/`two_handed_conflict`, 429 `rate_limited` (30/min per IP, shared with the editor's `?/save` action); new items are watched (`watchMissing`). `GET /api/builds/:slug` → `{slug, name, server, createdAt, slots}`, 404 `build_not_found`. `GET /api/builds/:slug/sheet?lang=&city=` (default `Caerleon`) → `{itemPower, stats: [{theme, key, label, value}], cost: {total, partial, items: [{slot, itemId, price, date, stale, excluded}]}}`, priced with `sellPriceMin` at the item's quality on the build's server.
- Pages `/<lang>/builds/new`, `/<lang>/builds/<slug>` and `/<lang>/builds/compare` call `lib/server/builds` from `+page.server.ts`; the editor state (`name`, `<slot>=<itemId>:<quality>`, `city`, slot search `pick`/`pq`/`ptier`/`pench`) lives in the query string.
- Every importer run (including `--if-empty`) upserts `game-constants.json` and `city-bonuses.json`.
- Price responses are cached server-side 2 minutes. Write routes are rate-limited per IP (30/min).
- Every screen's state lives in the URL query string.
- UI messages are flat keys namespaced by prefix: `common_`, `market_`, `craft_`, `builds_`, `glossary_`.
- Cookies: `lang` (explicit choice, wins over `Accept-Language` on `/`), `server`.
- The collector logs one JSON object per line on stdout (`level`, `msg`, fields).
- `GET /api/craft/ranking?category=&craftCity=&sort=profit|margin&focus=&premium=&buyStrategy=&sellStrategy=&server=&lang=&limit=&offset=` → `{items: [{itemId, name, profitPerBatch, profitPerUnit, margin, stale, warnings}], total, constantsVersion}`; null sort values last by name; 400 `invalid_query`, 500 `constants_missing`; unknown category = empty list. Loaded with one query per kind of data (recipes, items, prices, volumes, constants).
- `GET /api/prices/gaps?item=|category=&quality=&premium=&server=&lang=&limit=&offset=` → `{items: [{itemId, name, buyCity, buyPrice, buyDate, sellCity, sellPrice, sellDate, margin, marginPct, stale}], total}`; exactly one of `item`/`category`, else 400 `invalid_query`; positive margins only, by margin descending.
- Ranking and gaps responses are cached server-side `PRICE_CACHE_SECONDS` per parameter set (pagination excluded); pages `/<lang>/craft/ranking` and `/<lang>/market/routes` call `rankCrafts`/`getPriceGaps` from `+page.server.ts`.

## Auth

None in v1.

## Configuration (env vars)

| Var | Default | Use |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://albion:albion@localhost:5432/albion` | All processes |
| `PORT` | `8080` | Web app |
| `DEFAULT_SERVER` | `europe` | `europe`, `west`, `east` |
| `STALE_AFTER_HOURS` | `6` | Staleness threshold |
| `PRICE_CACHE_SECONDS` | `120` | Web price cache TTL; 0 disables (tests) |
| `DUMPS_DIR` | `tests/fixtures/dumps` | Importer input (a checkout of ao-bin-dumps in production) |
| `AODP_SERVERS` | `europe` | Collector: comma list of `europe`, `west`, `east` |
| `AODP_BASE_URL_EUROPE` / `_WEST` / `_EAST` | `https://europe.albion-online-data.com` / `https://west.albion-online-data.com` / `https://east.albion-online-data.com` | Collector; tests point them at a fake |
| `AODP_MAX_RPM` | `120` | Collector cap |
| `AODP_MAX_PER_5MIN` | `250` | Collector cap per rolling 300 s |
| `COLLECTOR_PASS_SECONDS` | `300` | Time between pass starts |
| `COLLECTOR_ONCE` | unset | `1` = one pass then exit |
| `COLLECTOR_PASSES` | `0` | Tests: run n passes then exit (0 = forever) |
| `COLLECTOR_CLOCK_SCALE` | `1` | Tests: speeds up limiter windows, backoff and pass interval |
| `COLLECTOR_ENABLED` | `1` | Entrypoint starts `build/collector` in the background |
| START_POSTGRES | 1 | Entrypoint starts the bundled Postgres; 0 when DATABASE_URL points elsewhere (compose) |
| `BACKUP_ENABLED` | `1` | Entrypoint runs `scripts/backup.sh` daily at 04:00 UTC |
| `BACKUP_DIR` | `/var/lib/postgresql/backups` | Backup files `albion-YYYY-MM-DD.dump`, 7 newest kept |

## Deployment

- One `Dockerfile` (Debian bookworm base) holding PostgreSQL 16, Bun, the built web app and the collector binary (built in a Go stage). `docker/entrypoint.sh` initialises the data directory on first start, starts Postgres, applies migrations, runs the importer on the bundled sample if `items` is empty, starts the collector in the background (`COLLECTOR_ENABLED=1`; if it exits, the entrypoint logs it and the web app keeps running) and the web app on `$PORT` (8080).
- `GET /health` answers 200 `{"status":"ok"}` once the database answers. `GET /api/health` reports freshness (`lastImportAt`, `lastCollectorPassAt`, `staleAfterHours`).
- The entrypoint starts a background backup loop (`BACKUP_ENABLED=1`) that runs `scripts/backup.sh` at 04:00 UTC; a failed backup is logged and the app keeps running. Restore with `scripts/restore.sh <file>`. Operations are documented in `docs/operations.md`.
- `docker-compose.yml` (web, postgres) is kept for production, with a `backups` volume on the web service; the forge never uses it.

The runtime image also copies `src/lib/calc/buildFields.ts`, imported by the importer.

## Testing

- e2e tests use `seedE2e` (fixture import, collector run once against the fake AODP with dates shifted to now, two saved builds); they cover axe (every docs/ui.md page × en/fr), keyboard walks, reduced motion, screen states and the three docs/prd.md journeys.
- `docs/acceptance.md` maps every success criterion to a test; `scripts/acceptance-doc.test.ts` checks it.
- `scripts/backup.test.ts` restores a backup into a second test database and compares row counts per table.
- Tests start the entrypoint with `COLLECTOR_ENABLED=0 BACKUP_ENABLED=0`.
- `make test`: `npm ci` if needed, `svelte-kit sync`, lint (eslint, prettier check, `svelte-check`), i18n key parity, `bun test src importer scripts`, then build and the e2e tests. Go steps (`go vet`, `gofmt -l`, `go test ./...`) run only when `collector/go.mod` exists. `scripts/go-checks.sh` gives `go test` a database through `TEST_DATABASE_URL`.
- Test databases come from `scripts/test-db.ts` (PostgreSQL 16 from the image via initdb + pg_ctl, free port, migrated).
- `make build`: builds the web app (`build/`) and, when `collector/go.mod` exists, the collector binary (`build/collector`).
- Tests never call AODP, GitHub or the render service: AODP is replayed from `tests/fixtures/aodp/` by a local fake server, dumps come from `tests/fixtures/dumps/`.
- Acceptance tests live in `tests/acceptance/<story>/run.sh`; they start their own Postgres (initdb + pg_ctl) on a free port and the built app on a free port.
- `make test` ends with `make load`: `scripts/load-ranking.ts` seeds 2,000 craftable items of one category (`scripts/seed-ranking.ts`) on a test database, starts the built app and fails when the p95 of 50 warm `/api/craft/ranking` requests reaches 300 ms.
