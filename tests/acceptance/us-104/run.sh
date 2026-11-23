#!/usr/bin/env bash
# Acceptance tests for #104: the Trade Routes page /<lang>/market/routes.
#
#   routes.test.ts     HTTP criteria (APP_URL: PRICE_CACHE_SECONDS=0, STALE_AFTER_HOURS=6; NODB_URL: no database)
#   browser.test.ts    the two (browser) criteria
#   i18n.test.ts       make i18n, market_routes_ keys, docs/ui.md
#   toolchain.test.ts  make test from a clean checkout (takes minutes)

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the app tests will fail"

export STALE_AFTER_HOURS=6
export DEFAULT_SERVER=europe

if start_test_db; then
  export ROUTES_DB_URL=$DATABASE_URL
  PRICE_CACHE_SECONDS=0 start_app APP_URL "$ROUTES_DB_URL" || true
fi
# Nothing listens on port 9: the database is unreachable.
start_app NODB_URL "postgres://postgres@127.0.0.1:9/none" || true
unset DATABASE_URL

bun test --timeout 60000 \
  ./tests/acceptance/us-104/routes.test.ts \
  ./tests/acceptance/us-104/browser.test.ts \
  ./tests/acceptance/us-104/i18n.test.ts \
  ./tests/acceptance/us-104/toolchain.test.ts
