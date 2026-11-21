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
- `src/lib/server/shell/constants.ts`: `getConstantsVersion(db)`, the latest `game_constants.effective_from` (`YYYY-MM-DD`, or null), shown on `/<lang>/about`.
- `src/hooks.server.ts` also ends the db pool on adapter-node's `sveltekit:shutdown`, so SIGTERM stops the app.
- `scripts/test-db.ts`: `startTestDb() → {url, stop}` (initdb + pg_ctl from PATH, free port, migrated) and `bun scripts/test-db.ts serve` (prints `DATABASE_URL=<url>`, stops on SIGTERM). Use it in any test needing Postgres.
- `src/lib/server/catalog/`: `query.ts` (`itemsQuerySchema`), `items.ts` (`searchItems`, `listCategories`; LIKE wildcards escaped, `fr` also matches English names); served by `src/routes/api/items/+server.ts`; `getItem(db, id, lang)` (item sheet with recipes, resource names in one query) is served by `src/routes/api/items/[id]/+server.ts`.
- `src/lib/text.ts`: `normalizeSearch`, shared by importer and search (never imports `lib/server`).
- `importer/parse.ts`: pure `parseDumps(items, formatted)` → item/recipe rows + `unresolved`; dump fields in [docs/dumps.md](docs/dumps.md).
- `importer/index.ts`: `runImport({dumpsDir, db})`, `hasItems(db)`; CLI flag `--if-empty` skips the import when `items` has rows (one transaction: upsert items, replace recipes, upsert `locations.ts` and `game-constants.json` (zod-checked, ships `[]`), insert a `data_runs` row) + CLI. Dumps are validated before the db is touched; failure = one stderr line, exit 1.
- `tests/fixtures/dumps/`: trimmed ao-bin-dumps sample (58 rows, Prettier-ignored); rebuild with `scripts/build-dump-fixture.ts` from a local dump checkout.
- `src/**/*.test.ts`, `importer/*.test.ts`: unit tests next to the code.
- `scripts/`: dev/test helpers (`go-checks.sh` = Go steps of `make test`, `check-i18n.ts` = key parity of the catalogs).
- `eslint/`: local ESLint rules; `no-raw-text.js` rejects UI text hard-coded in `.svelte` markup and text attributes (`alt`, `title`, `placeholder`, `aria-label`...).
- `tests/support/` (`browser.ts` `launchBrowser()`, `app.ts` `startApp({databaseUrl})`) and `tests/e2e/*.e2e.test.ts`: browser harness, run by `make e2e` (after `make build`; `make test` runs it last). Playwright comes from `$PLAYWRIGHT_DIR`, never a dependency.
- `src/routes/[lang=lang]/market/`: search page; `+page.server.ts` drops invalid filters one by one and calls `searchItems`/`listCategories`; the GET form disables empty fields on submit so the URL stays `?q=bag&tier=4`. Category labels: `glossary_category_<id>` in a map in `+page.svelte` (add an entry + both catalogs for a new category).
- `src/routes/[lang=lang]/market/[itemId]/`: item sheet (`getItem` direct, null → `error(404)` themed by `+error.svelte`); `src/lib/recent.ts` (`addRecent`/`getRecent`, localStorage `ac.recentItems`, max 8) is called from a `$effect` on the sheet.
- `src/lib/servers.ts`, `src/lib/cookies.ts`: server ids, preference cookies (`lang`, `server`, path `/`, one year). The layout `src/routes/[lang=lang]/+layout.svelte` renders Header/ServerSelect/LangSwitch/Footer from `$lib/ui`.
- `src/routes/[lang=lang]/+page.ts`: home; the only page reading `/api` (`/api/health` via Kit `fetch`, shape in `src/lib/freshness.ts`); `src/lib/age.ts` `ageOf` floors min/h/d. Recent items render client-side in `onMount` (`home-recent-items` is always-present container). Home message keys are `common_home_*` (`check-i18n.test.ts` allows only the 5 prefixes).
- Deployment: `Dockerfile` (node bookworm build stage; `debian:bookworm-slim` runtime with PGDG `postgresql-16`, the Bun binary from `oven/bun`, `build/`, prod `node_modules`, `drizzle/`, `importer/`, `src/lib/server` + `servers.ts`/`text.ts` for the migrate/import CLIs, `tests/fixtures/dumps`). A new runtime import of those CLIs must be added to the `COPY` lines. `docker/entrypoint.sh` works from `APP_DIR` (default `/app`): `START_POSTGRES=1` (default) inits `PGDATA` and starts the bundled Postgres (`DATABASE_URL` defaults to it), `0` uses `DATABASE_URL`; then migrates (retrying 30 s), `bun importer/index.ts --if-empty` on `DUMPS_DIR`, `exec bun build/index.js` on `PORT` (8080). `docker-compose.yml` (web + postgres:16) is production-only; no Docker in CI: us-17 runs the entrypoint directly.
- `tests/acceptance/<story>/`: frozen acceptance tests; `tests/acceptance/support/` is the shared, editable helper layer.

## Conventions

- Strict TypeScript; Prettier (single quotes, width 120) and ESLint must pass (`make lint`).
- Zod on every input: env vars, request bodies, query strings, external data.
- API errors are `{ "code": "<snake_case>", "message": "<English text>" }`; the UI translates `code`.
- UI messages are flat keys namespaced by prefix (`common_`, `market_`, `craft_`, `builds_`, `glossary_`).
- Markdown and `tests/acceptance/` are excluded from Prettier and ESLint (see `.prettierignore`, `eslint.config.js`).

## Commands

```sh
make test     # what CI runs first: deps (npm ci if needed), i18n, lint, unit (bun test), Go steps if collector/go.mod exists
make i18n     # bun scripts/check-i18n.ts: en.json and fr.json must have the same keys
make build    # vite build into build/; run with `bun build/index.js`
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

<!-- One line per trap that cost an attempt: what happened, what to do instead. -->

- Doc edits: when a story gives a table cell or line text, replace the whole old cell; a leftover tail from the previous text fails review even when `run.sh` passes.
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
