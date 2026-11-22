#!/usr/bin/env bash
# Acceptance tests for #88: "Forge page: craft form, profit summary and warnings".
#
#   page.test.ts       HTTP on the page setup (BASE_URL, PAGE_DB_URL): defaults, result vs API, en/fr, stale, loss, candidates,
#                      watchlist, invalid parameters
#   errors.test.ts     no reachable database (NODB_URL), emptied game_constants (NOCONST_URL, NOCONST_DB_URL)
#   browser.test.ts    (browser) language switch, reload, form submit
#   i18n.test.ts       make i18n, new keys are craft_*
#   toolchain.test.ts  make test passes from a clean checkout (takes minutes; includes the updated us-7 test)
#
# The apps are started directly (`bun build/index.js`), not through a container. STALE_AFTER_HOURS=6, PRICE_CACHE_SECONDS=0.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

export PRICE_CACHE_SECONDS=0
export STALE_AFTER_HOURS=6
export DEFAULT_SERVER=europe

if start_test_db; then
  export PAGE_DB_URL=$DATABASE_URL
  start_app BASE_URL "$PAGE_DB_URL" || true
fi
if start_test_db; then
  export NOCONST_DB_URL=$DATABASE_URL
  start_app NOCONST_URL "$NOCONST_DB_URL" || true
fi
# Nothing listens on port 9: the database is unreachable.
start_app NODB_URL "postgres://postgres@127.0.0.1:9/none" || true
unset DATABASE_URL

bun test --timeout 60000 \
  ./tests/acceptance/us-88/page.test.ts \
  ./tests/acceptance/us-88/errors.test.ts \
  ./tests/acceptance/us-88/browser.test.ts \
  ./tests/acceptance/us-88/i18n.test.ts \
  ./tests/acceptance/us-88/toolchain.test.ts
