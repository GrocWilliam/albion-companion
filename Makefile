SHELL := /bin/bash

# Bun, Go and the PostgreSQL 16 binaries come from the CI image, on PATH: nothing here installs them.
BIN := node_modules/.bin

.PHONY: deps paraglide i18n lint unit go e2e test build dev migrate db-generate import load

# npm ci only when node_modules is missing or older than package-lock.json
# (npm writes node_modules/.package-lock.json on every install).
deps: node_modules/.package-lock.json

node_modules/.package-lock.json: package-lock.json
	npm ci --no-audit --no-fund
	@touch $@

# Compiles messages/*.json into src/lib/paraglide/ (generated, git-ignored); options in project.inlang/paraglide.config.js.
paraglide: deps
	$(BIN)/paraglide-js compile --silent

# Key parity of messages/en.json and messages/fr.json.
i18n:
	bun scripts/check-i18n.ts

lint: paraglide
	$(BIN)/svelte-kit sync
	$(BIN)/eslint .
	$(BIN)/prettier --check .
	$(BIN)/svelte-check --tsconfig ./tsconfig.json --fail-on-warnings

unit: paraglide
	bun test --timeout 180000 src importer scripts eslint tests/support

# Go steps run only when the collector module exists; go comes from PATH.
go:
	@if [ -f collector/go.mod ]; then bash scripts/go-checks.sh; else echo "no collector/go.mod: Go steps skipped"; fi

# Browser tests (tests/e2e) against the built app; needs Chromium and playwright-core (CHROMIUM_PATH, PLAYWRIGHT_DIR).
e2e: build
	bun test tests/e2e

test: deps i18n lint unit go e2e load

# Web build only (the Dockerfile's build stage has no Go; its collector stage builds the binary).
build-web: deps
	$(BIN)/vite build

build: build-web
	@if [ -f collector/go.mod ]; then cd collector && go build -o ../build/collector ./cmd/collector; fi

dev: paraglide
	DATABASE_URL="$${DATABASE_URL:-postgres://albion:albion@localhost:5432/albion}" $(BIN)/vite dev

# Applies the drizzle/ migrations to $DATABASE_URL (journal table: already applied ones are skipped).
migrate: deps
	bun src/lib/server/db/migrate.ts

# Generates a new migration in drizzle/ from src/lib/server/db/schema.ts. Never edit a committed migration.
db-generate: deps
	$(BIN)/drizzle-kit generate

# Loads the dumps in $DUMPS_DIR (default tests/fixtures/dumps) into $DATABASE_URL (idempotent).
import: deps
	bun run importer/index.ts

# Ranking load test: p95 of GET /api/craft/ranking on 2,000 items must stay under 300 ms (LOAD_P95_LIMIT_MS).
load: build
	bun scripts/load-ranking.ts
