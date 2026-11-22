#!/usr/bin/env bash
# Acceptance tests for #85: "Catalog: craftable filter and item names lookup".
#
# Criteria:
#  1. GET /api/items?craftable=1&limit=100: 200, every returned id has a recipe, total = distinct items with a recipe.
#  2. q=bag&craftable=1 keeps T4_BAG; q=T4_HIDE&craftable=1 drops the raw resource T4_HIDE.
#  3. Without craftable (and with craftable=0) the body is unchanged: first 100 ids by id, raw resources included.
#  4. craftable=yes (and 2, true) → 400 with {code, message} (code invalid_query).
#  5. getItemNames(db, ['T4_BAG','NOPE'], en|fr) → the name of T4_BAG only.
#  6. Null French name → fr lookup falls back to English.
#  7. getItemNames(db, [], en) → {}.
#  8. make test passes from a clean checkout (toolchain.test.ts, takes minutes).
#
#   craftable.test.ts  criteria 1-4 (HTTP, the built app on a free port, fixture imported)
#   names.test.ts      criteria 5-7 (the catalog function on the test database)
#   toolchain.test.ts  criterion 8
#
# Builds unless FORGE_PREBUILT is set. Run from anywhere: bash tests/acceptance/us-85/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the HTTP tests will fail"
start_test_db || true
if [ -n "${DATABASE_URL:-}" ]; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  [ -f build/index.js ] && { start_app BASE_URL "$DATABASE_URL" || true; }
fi

bun test --timeout 60000 \
  ./tests/acceptance/us-85/craftable.test.ts \
  ./tests/acceptance/us-85/names.test.ts \
  ./tests/acceptance/us-85/toolchain.test.ts
