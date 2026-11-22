#!/usr/bin/env bash
# Acceptance tests for #89: "Forge page: crafting tree with buy/craft toggles, shopping list and price dates".
#
#   page.test.ts       HTTP on the page setup (BASE_URL, PAGE_DB_URL): tree, toggles, shopping list, constants version
#   browser.test.ts    (browser) clicking a craft-tree-toggle
#   i18n.test.ts       make i18n, new keys are craft_*
#   toolchain.test.ts  make test passes from a clean checkout (takes minutes)
#
# The app is started directly (`bun build/index.js`), not through a container. STALE_AFTER_HOURS=6, PRICE_CACHE_SECONDS=0.
# The fixture has no recipe for T4_CLOTH: the tests that need a T4_CLOTH toggle insert one into the test database.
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
unset DATABASE_URL

bun test --timeout 60000 \
  ./tests/acceptance/us-89/page.test.ts \
  ./tests/acceptance/us-89/browser.test.ts \
  ./tests/acceptance/us-89/i18n.test.ts \
  ./tests/acceptance/us-89/toolchain.test.ts
