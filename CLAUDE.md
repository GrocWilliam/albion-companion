# Project memory

<!-- The forge's agents read this file on every run. The first story fills it in; every story keeps it true. -->

What this project is, in two sentences: Albion Companion is an EN/FR web app for Albion Online players: builds, city
prices and craft profit. It works from public data only (AODP prices, ao-bin-dumps game data).

This file is the project's memory for the forge's agents. Keep it short, true and current: update it in the same commit
as any change that makes it wrong, and add what the next agent would otherwise rediscover the hard way.

## Stack

- SvelteKit 2 + Svelte 5 (runes), TypeScript `strict`, `@sveltejs/adapter-node` building into `build/`, run with `bun build/index.js`.
- Vite 8, Tailwind CSS v4 via `@tailwindcss/vite` (`src/app.css`), Zod 4, Drizzle ORM + postgres.js (PostgreSQL 16).
- Tests: `bun test` (`bun:test`), never Vitest. Types from `@types/bun`.
- TypeScript is pinned to `~6.0` (typescript-eslint and Kit 2 do not accept TS 7). Kit stays on 2.x, so adapter-node stays on 5.x (6.x needs Kit 3).
- npm with a committed `package-lock.json`. Bun, Go and the PostgreSQL 16 binaries come from the CI image (`PATH`): never add `bun` to package.json, never download Bun or Go.

## Layout

References: [docs/prd.md](docs/prd.md) (product), [docs/architecture.md](docs/architecture.md) (structure, enforced by the reviewer) and [docs/ui.md](docs/ui.md) (design).

- `src/routes/`: pages and endpoints. `/` only redirects (302) to `/<lang>` (`+page.server.ts`); every page lives under `src/routes/[lang=lang]/` (matcher `src/params/lang.ts`: `en`|`fr`).
- i18n: Paraglide JS, `project.inlang/` (settings + `paraglide.config.js`: outdir, `custom-path` strategy), catalogs `messages/{en,fr}.json`, generated `src/lib/paraglide/` (git-ignored; `make paraglide` or the Vite plugin). Use `import { m } from '$lib/paraglide/messages'`. `src/hooks.server.ts` sets the per-request locale from the first path segment (`paraglideMiddleware`, no `reroute`) and fills `%paraglide.lang%` in `app.html`. `src/lib/i18n.ts` holds pure helpers (`localizePath`, `preferredLocale`, `localeFromPath`).
- `src/lib/ui/`: theme tokens (`tokens.ts` must match the `@theme` block of `src/app.css`), `contrast.ts`/`contrast-pairs.ts` (AA test) and the shared Svelte components (props only, no hard-coded strings; import from `$lib/ui`). `app.css` holds only font imports and `@theme`: body styles live as classes in `src/app.html`.
- `src/lib/server/config.ts`: `parseConfig(env)` + `config`, env vars parsed by Zod; never `$env/*` in `lib/server`.
- `src/lib/server/db/`: `schema.ts` (all tables, camelCase props over snake_case columns), `index.ts` (`db`, `createDb(url)`; lazy postgres.js pool), `migrate.ts` (`migrate(url)` + CLI). Migrations in `drizzle/` (config `drizzle.config.ts`); journal is `drizzle.__drizzle_migrations`.
- `src/lib/server/shell/health.ts`: `pingDb(db)` (`src/routes/health/+server.ts`: 200 ok / 503 down) and `getFreshness(db)` (`src/routes/api/health/+server.ts`: `lastImportAt` from the latest `data_runs` import, `staleAfterHours` from config).
- `src/lib/server/shell/constants.ts`: `getGameConstants(db, onDate)` + `GameConstants` (`crafting/constants.ts` re-exports them) and `getConstantsVersion(db)`, the latest `game_constants.effective_from` (`YYYY-MM-DD`, or null), shown on `/<lang>/about`.
- `src/hooks.server.ts` also ends the db pool on adapter-node's `sveltekit:shutdown`, so SIGTERM stops the app.
- `scripts/test-db.ts`: `startTestDb() → {url, stop}` (initdb + pg_ctl from PATH, free port, migrated) and `bun scripts/test-db.ts serve` (prints `DATABASE_URL=<url>`, stops on SIGTERM). Use it in any test needing Postgres.
- `src/lib/server/catalog/`: `query.ts` (`itemsQuerySchema`), `items.ts` (`searchItems` with `craftable` = has a recipe, `getItemNames` (fr falls back to en), `listCategories`; LIKE wildcards escaped, `fr` also matches English names; `GET /api/items` takes `craftable=1`); served by `src/routes/api/items/+server.ts`; `getItem(db, id, lang)` (item sheet with recipes, resource names in one query) is served by `src/routes/api/items/[id]/+server.ts`.
- `src/lib/server/market/` (`query.ts`, `prices.ts` `getLatestPrices[Cached]`, `history.ts` `getHistory` + `gold.ts` `getGold`: `GET /api/prices/history`, `GET /api/gold`, defaults to = now, from = to − 7 d, span ≤ 366 d), `request.ts` `serverFrom(cookies)`, `cache.ts` `ttlCache`: `GET /api/prices` (read-only on `price_snapshots`; cities sorted by code point, not display order). `isStale` in `src/lib/age.ts`.
- `src/lib/ui/chart.ts` (pure: `scaleLinear`, `timeTicks`, `niceTicks`, `linePath`) + `LineChart.svelte` (own SVG, no chart library; the `sr-only` table is the first `<table>` inside the element carrying the `data-testid`, series lines are the only `<path>`s with > 2 `L`, bars are `<rect>`).
- `src/routes/[lang=lang]/market/gold/`: gold page (`getGold` direct, `periodSchema`/`periodRange` of `src/lib/server/market/period.ts`: `?period=24h|7d|30d`, invalid → 7d; db error → crimson panel); the select `goto`s `?period=`. Times shown in UTC so SSR and hydration agree.
- `src/lib/server/market/gaps.ts`: `getPriceGaps(db, q, server, now, staleAfterHours)` (buy = cheapest `sellPriceMin` of the 7 crafting cities, sell = best `buyPriceMax` of all 8; margin after `market_tax_*`, only > 0, sorted, full list in a 200-entry `ttlCache`, page sliced per request; `constants_missing`), `gapsQuerySchema` in `query.ts`: `GET /api/prices/gaps`.
- `src/routes/[lang=lang]/market/routes/`: Trade Routes page (`getPriceGaps` direct; `kind=item|category`, `q`, `quality`, `premium=1`, invalid params fall back; item `q` = exact id (case-insensitive) else first `searchItems` hit; db/constants error → `routes-error`, status 200). Linked from `/market` by `market-routes-link`; messages `market_routes_*`.
- `src/lib/server/market/watchlist.ts` (`getWatchlist`, `isWatched`, `updateWatchlist`: the only writer of `watchlist` in the web app) and `src/lib/server/rate-limit.ts` (`rateLimiter`, shared `watchlistWriteLimiter` 30/60 s): `GET/PUT /api/watchlist`.
- `src/lib/calc/craft.ts`: pure `evaluateCraft(input, data)` (recursive chain: `choices[id]==='craft'` with a recipe is costed from its recipe, depth ≥ 5 always bought, `recipe_cycle` on ancestor loops), `CraftError` (`recipe_not_found`|`recipe_cycle`|`constants_missing`), `CONSTANT_KEYS` (all 10 required). Imports only `../age`; never `Date.now`/`new Date()` (the frozen us-83 test greps the source). Money is rounded only in the output (`round2`, half away from zero).
- `src/lib/server/crafting/`: `constants.ts` `getGameConstants(db, onDate)` (latest row ≤ date per key; `cityBonuses` = `city_bonus:*` keys of their newest date), `data.ts` `loadCraftData` (variant-0 recipes to depth 5 in one recursive CTE, quality-1 prices of the 8 `LOCATIONS` via `getLatestPricesCached`, `count24h` from scale-24 history ≤ 48 h old, null = no recipe) and `loadCraftDataMany` (roots by `rootIds` or `category` (category or subcategory, variant-0 recipe); prices of roots + direct resources in the given `cities` only; same assembly, fixed query count), `evaluate.ts` `evaluateCraftRequest(db, input, server, now)` (→ `{ok, result|code}`, then `watchMissing` on the tree), `query.ts` `craftBodySchema`. Served by `src/routes/api/craft/evaluate/+server.ts` (`craftEvaluateLimiter` 30/60 s, `cache-control: no-store`). `watchMissing` (watchlist.ts) inserts normal rows `on conflict do nothing` in one `insert … select` statement, skipping unknown ids.
- `src/lib/server/crafting/ranking.ts`: `rankCrafts(db, q, server, now, staleAfterHours)` evaluates each root of a category with `evaluateCraft` (buy/sell/craft city = `craftCity`, `choices: {}`), rows `{itemId, name, profitPerBatch, profitPerUnit, margin, stale, warnings}`, `sortRows` (non-null desc, ties name then id, nulls last), `recipe_cycle` = null row, `constants_missing` fails (checked by `constantsVersionOf` of `calc/craft.ts`); full list in a 200-entry `ttlCache`, `watchMissing` only on a miss. `rankingQuerySchema` (strict) in `query.ts`: `GET /api/craft/ranking`. The acceptance statement-count test imports `ranking.ts` with plain `bun`: its import graph must not use `$lib`/`$env` aliases.
- `src/routes/[lang=lang]/craft/ranking/`: ranking page (`rankCrafts` direct, 20 per page by `offset`; `parseRankingPageQuery` of `crafting/query.ts` drops invalid params one by one; no category = form only; db/constants error → `craft-error`, status 200; messages `craft_ranking_*`, category labels map as on the market page).
- `src/routes/[lang=lang]/craft/`: Forge page (GET form; `+page.server.ts` calls `evaluateCraftRequest` directly, `parseCraftPageQuery` of `crafting/query.ts` drops invalid params one by one; `recipe_not_found` = item text → `searchItems` candidates `craft-item-option`; db/constants errors → `craft-error`, status 200). Result also renders `craft-tree` (recursive snippet; toggle links rewrite `craft=` sorted from the page URL, names for every tree/shopping id via `getItemNames`), `craft-shopping-list` (cheapest city marked by a text label) and `craft-constants-version`. Messages `craft_*`; numbers via `Intl.NumberFormat(lang)`, dates in UTC.
- `src/lib/text.ts`: `normalizeSearch`, shared by importer and search (never imports `lib/server`).
- `importer/parse.ts`: pure `parseDumps(items, formatted)` → item/recipe rows + `unresolved`; dump fields in [docs/dumps.md](docs/dumps.md).
- `importer/city-bonuses.json` holds the crafting cities' bonus categories; `loadConstants(tx)` (both files, upsert, every run, also on `--if-empty` skips; docs/game-constants.md) is called by `runImport`.
- `importer/index.ts`: `runImport({dumpsDir, db})`, `hasItems(db)`; CLI flag `--if-empty` skips the import when `items` has rows (one transaction: upsert items, replace recipes, upsert `locations.ts` and `game-constants.json` (zod-checked, ships the 10 craft constants), insert a `data_runs` row) + CLI. Dumps are validated before the db is touched; failure = one stderr line, exit 1.
- `tests/fixtures/dumps/`: trimmed ao-bin-dumps sample (58 rows, Prettier-ignored); rebuild with `scripts/build-dump-fixture.ts` from a local dump checkout.
- `src/**/*.test.ts`, `importer/*.test.ts`: unit tests next to the code.
- `collector/`: Go module `albion-companion/collector` (pgx/v5; `go.sum` committed, no vendoring, no `toolchain` line). `cmd/collector` (`config.go` `parseConfig(getenv)`, `main.go`: slog JSON logger on stdout, pgxpool, pass loop, SIGTERM exits 0; config/db errors = one `ERROR` line, exit 1), `internal/limit` (`Clock` with `RealClock`/`ScaledClock`/`FakeClock`, `Limiter`, `Backoff`). Go tests needing Postgres use `TEST_DATABASE_URL` and `t.Skip` without it. `internal/aodp` (`Client.Gold`: gzip, `Limiter.Wait` before each attempt, 429/5xx/network = backoff and retry, 5 failures or other 4xx = `ErrSkipped`; `Requests()` counts attempts; `Prices`/`History` + `Batches` (ids grouped so each URL stays under 4,000 chars; 0 prices and `0001-01-01` dates → nil, qualities outside 1–5 dropped) in `market.go`), `internal/store` (`UpsertGold`, `InsertRun`, `Watchlist`, `Locations`, `InsertSnapshots` (only when the 4 price dates differ from the latest row), `UpsertHistory`, `Retain` (snapshots: drop > 12 months, keep the last per UTC hour beyond 14 days); arrays via `unnest`), `internal/pass` (`Due(priority, n)` with a 0-based pass counter; `Loop`: pass start to pass start on the collector clock, pass limit, retention before the first pass at/after 03:00 UTC of each date (in memory), cancelled ctx = nil; `Run`: only due items, per server prices batches, history scales 1/6/24, then gold; rows of ids outside the batch or unknown cities are dropped (FKs); a skipped batch counts in `skippedBatches`; ends with a `data_runs` row). `tests/fixtures/aodp/` (hand-written AODP-shaped files, Prettier-ignored) feeds the fake `tests/acceptance/support/aodp.ts`.
- `scripts/`: dev/test helpers (`seed-ranking.ts` `seedRanking(url, {count, category})` writes a big recipe/price category directly; `load-ranking.ts` = `make load`; `go-checks.sh` = Go steps of `make test`, `check-i18n.ts` = key parity of the catalogs).
- `eslint/`: local ESLint rules; `no-raw-text.js` rejects UI text hard-coded in `.svelte` markup and text attributes (`alt`, `title`, `placeholder`, `aria-label`...).
- `tests/support/` (`browser.ts` `launchBrowser()`, `app.ts` `startApp({databaseUrl})`) and `tests/e2e/*.e2e.test.ts`: browser harness, run by `make e2e` (after `make build`; `make test` runs it last). Playwright comes from `$PLAYWRIGHT_DIR`, never a dependency.
- `src/routes/[lang=lang]/market/`: search page; `+page.server.ts` drops invalid filters one by one and calls `searchItems`/`listCategories`; the GET form disables empty fields on submit so the URL stays `?q=bag&tier=4`. Category labels: `glossary_category_<id>` in a map in `+page.svelte` (add an entry + both catalogs for a new category).
- `src/routes/[lang=lang]/market/[itemId]/`: item sheet (`getItem` direct, null → `error(404)` themed by `+error.svelte`); `src/lib/recent.ts` (`addRecent`/`getRecent`, localStorage `ac.recentItems`, max 8) is called from a `$effect` on the sheet.
- Market page watchlist: `load` also returns `getWatchlist`; form actions `?/track`/`?/untrack` (`+page.server.ts`, shared `watchlistWriteLimiter`, 303 back to the same URL minus the `?/action` key, 400 unknown item, 429 rate limit). Forms post to `?/track&<current search>` so filters survive; messages `market_watchlist_*`, `market_track*` (the acceptance helper finds them by key regex: only the rate-limit text may contain `rate`/`limit`, only the unknown-item one `unknown`).
- `src/lib/server/market/watch-actions.ts`: `track`/`untrack` form actions (limiter, 303 back with the query), shared by the market page and the item sheet (a `+page.server.ts` cannot export anything but Kit's names). The sheet `[itemId]/+page.server.ts` also loads the 8-city price table (fixed city order, per-value stale) with `?quality=`, `?period=`, `?scale=`.
- Item sheet history chart (`[itemId]/+page.svelte`): fetches `/api/prices/history` in `$effect` (skeleton → chart / EmptyState / crimson error; messages `market_history_*`, `market_scale_*`); `LineChart` takes `bind:hiddenSeries` (the page sums volume bars of shown cities, bucketed per minute since cities' timestamps differ by ms) and `pointTable` (sr-only table with one row per point; `hidden` is an HTML attribute, hence the name).
- `src/lib/servers.ts`, `src/lib/cookies.ts`: server ids, preference cookies (`lang`, `server`, path `/`, one year). The layout `src/routes/[lang=lang]/+layout.svelte` renders Header/ServerSelect/LangSwitch/Footer from `$lib/ui`.
- `src/routes/[lang=lang]/+page.ts`: home; the only page reading `/api` (`/api/health` via Kit `fetch`, shape in `src/lib/freshness.ts`); `src/lib/age.ts` `ageOf` floors min/h/d. Recent items render client-side in `onMount` (`home-recent-items` is always-present container). Home message keys are `common_home_*` (`check-i18n.test.ts` allows only the 5 prefixes).
- Deployment: `Dockerfile` (node bookworm build stage; `debian:bookworm-slim` runtime with PGDG `postgresql-16`, the Bun binary from `oven/bun`, `build/`, prod `node_modules`, `drizzle/`, `importer/`, `src/lib/server` + `servers.ts`/`text.ts` for the migrate/import CLIs, `tests/fixtures/dumps`). A new runtime import of those CLIs must be added to the `COPY` lines. `docker/entrypoint.sh` works from `APP_DIR` (default `/app`): `START_POSTGRES=1` (default) inits `PGDATA` and starts the bundled Postgres (`DATABASE_URL` defaults to it), `0` uses `DATABASE_URL`; then migrates (retrying 30 s), `bun importer/index.ts --if-empty` on `DUMPS_DIR`, then, when `COLLECTOR_ENABLED` (default `1`) and `build/collector` is executable, runs it in the background (`( rc=0; build/collector || rc=$?; log "collector exited with $rc" ) &` (the subshell inherits `set -e`: a bare `build/collector; log ...` dies before logging); missing binary = logged and skipped; its env passes through), then `exec bun build/index.js` on `PORT` (8080). The Dockerfile builds the collector in a `golang:1.27-bookworm` stage (`CGO_ENABLED=0`) and copies it to `/app/build/collector`; `startEntrypoint` in `tests/acceptance/support/deploy.ts` sets `COLLECTOR_ENABLED=0` by default so no test hits the real AODP. `docker-compose.yml` (web + postgres:16) is production-only; no Docker in CI: us-17 runs the entrypoint directly.
- `tests/acceptance/<story>/`: frozen acceptance tests; `tests/acceptance/support/` is the shared, editable helper layer.

## Conventions

- Strict TypeScript; Prettier (single quotes, width 120) and ESLint must pass (`make lint`).
- Zod on every input: env vars, request bodies, query strings, external data.
- API errors are `{ "code": "<snake_case>", "message": "<English text>" }`; the UI translates `code`.
- UI messages are flat keys namespaced by prefix (`common_`, `market_`, `craft_`, `builds_`, `glossary_`).
- Markdown and `tests/acceptance/` are excluded from Prettier and ESLint (see `.prettierignore`, `eslint.config.js`).

## Commands

```sh
make test     # what CI runs first: deps (npm ci if needed), i18n, lint, unit (bun test), Go steps if collector/go.mod exists, e2e, load
make load     # build, then bun scripts/load-ranking.ts: p95 of GET /api/craft/ranking on 2,000 seeded items must be < 300 ms (`LOAD_P95_LIMIT_MS`)
make i18n     # bun scripts/check-i18n.ts: en.json and fr.json must have the same keys
make build-web # vite build only (no Go; the Dockerfile's build stage uses it)
make build    # build-web + `build/collector` when `collector/go.mod` exists; run with `bun build/index.js`;  
make go       # go vet, gofmt -l, go test ./... in collector/ against a throwaway db (scripts/go-checks.sh)
make dev      # vite dev against $DATABASE_URL
make migrate  # apply drizzle/ migrations to $DATABASE_URL (idempotent)
make import   # load $DUMPS_DIR (default tests/fixtures/dumps) into $DATABASE_URL (idempotent; needs a migrated db)
make db-generate  # drizzle-kit generate a new migration from schema.ts; never edit a committed migration
bun scripts/test-db.ts serve   # throwaway migrated PostgreSQL 16; prints DATABASE_URL=<url>
make lint     # svelte-kit sync, eslint, prettier --check, svelte-check
make unit     # bun test src importer scripts eslint
bash tests/acceptance/<story>/run.sh   # one story's acceptance tests
```

## Skills

The forge's defaults are the `stack-ui`, `stack-api`, `stack-db`, `stack-tests`, `stack-debug`, `stack-i18n` and `stack-security` skills. Where this
project differs, say so here; project-specific how-tos go in `.claude/skills/`.

- Tests use `bun test`, not Vitest (overrides `stack-tests`). Test databases are PostgreSQL 16 from the image (initdb + pg_ctl), not PGlite (overrides `stack-db`).

## Pitfalls

- adapter-node assumes `https` without `ORIGIN`/`PROTOCOL_HEADER`, so Kit's CSRF origin check 403s every plain-http form POST: `csrf.checkOrigin` is off and `crossSiteForm` in `src/hooks.server.ts` compares hosts only.
- Hooks that stop a browser, app or Postgres (e2e `afterAll`) need an explicit timeout (60 s): the 5 s default failed on loaded CI.
- e2e actions need a generous Playwright timeout (20 s, test 60 s): the toolchain acceptance tests run `make test` (with e2e) while other CI shards load the box, and a 5 s `click` timed out waiting for a stable link.
- `make unit` passes `--timeout 60000`: bun's 5 s default also bounds `beforeAll` hooks, and starting a throwaway Postgres exceeds it on a loaded CI box.

<!-- One line per trap that cost an attempt: what happened, what to do instead. -->

- Doc edits: when a story gives a table cell or line text, replace the whole old cell; a leftover tail from the previous text fails review even when `run.sh` passes.
- `scripts/test-db.ts` stops the server by SIGQUIT to the postmaster and polls its pid: `pg_ctl stop` polls once a second and took 4 s under load, which bun's 5 s default `afterAll` budget did not allow. A zombie still answers `kill(pid, 0)` when the parent does not reap it (CI containers), so `alive()` also reads state `Z` from `/proc`. Its temp dir is removed by a detached `rm -rf` (`removeLater`; `bun test` never fires `process.on('exit')`): a synchronous `rmSync` of the data dir took seconds on a loaded CI disk and made `stop()` slow.
- The postgres.js pool keeps the process alive: anything that opens one (app, CLI, test) must `end()` it, or SIGTERM / test runs hang.
- Enchanted ids: equipment levels come from `enchantments.enchantment` (`T5_MAIN_SWORD@2`); enchanted resources are their own `_LEVEL<n>` entries whose id still needs `@<n>` (`T5_METALBAR_LEVEL2@2`).
- svelte-check type-checks `importer/` and `scripts/` too (`kit.typescript.config` in `svelte.config.js`).
- svelte-check also type-checks `tests/`: the frozen acceptance tests import `.ts` paths, hence `allowImportingTsExtensions` in `tsconfig.json`.
- ESLint tests: `lintText` with the repo config fails to parse a `.svelte` path not on disk (TS project service); test rules with `overrideConfigFile: true` and `svelte.configs.base`.
- `vite build`/`make build` writes Paraglide files into `project.inlang/` (`cache/`, `.lix/`, `README.md`...): keep them in `.prettierignore`/`.gitignore`, or `make test` fails after a build.
- CI runs as root and `initdb` refuses root: `scripts/test-db.ts` runs initdb/pg_ctl as the `postgres` (else `nobody`) user when uid is 0. Any new code spawning PostgreSQL binaries must do the same (`serverAccount`).
- Unmatched URLs under `/<lang>` only get the language layout through the catch-all `[lang=lang]/[...rest]/+page.server.ts` (404): without it SvelteKit renders the bare root error page.
- `svelte/no-navigation-without-resolve` flags `href={...}` in `src/lib/ui` and on pages (also external URLs): links are locale-prefixed with no base path, so those files disable the rule with a comment (`<!-- eslint-disable svelte/no-navigation-without-resolve -- reason -->`, as the footer and About page do).
- Message prefixes are pinned by the frozen us-2 docs test (the exact list in `docs/architecture.md`): a new prefix breaks it, so namespace new keys under an existing prefix (e.g. `common_about_*`).
- `LangSwitch` has `data-sveltekit-reload`: a client-side navigation keeps the old Paraglide locale in the browser, so the page would render in the wrong language.
- The market page load catches db errors and renders empty: us-7's frozen `run.sh` starts the app with no database and expects `/en/market` to answer 200.
- The root layout sets `<body data-hydrated="true">` in `onMount`: the browser harness (`tests/acceptance/support/browser.ts`) waits for it before any click or select, since handlers are not attached before hydration.
- `src/hooks.server.ts` also sets the `lang` cookie on every GET under `/<lang>`: the language switch's `onclick` cookie is missed when the click lands before hydration (us-7 flaked on loaded CI).
