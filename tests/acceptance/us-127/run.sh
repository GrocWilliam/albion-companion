#!/usr/bin/env bash
# Acceptance tests for #127: "Compare 2 to 4 builds against a reference".
#
#   compare.test.ts          HTTP on the imported fixture: 4 builds a..d against a (columns in order, Reference mark,
#                            item power 700/800/700/900, diffs +100 +14.3% / 0 0.0% / +200 +28.6%, best only on d),
#                            stat rows (diffs, best, lower-is-better weight), default and chosen reference (-100 -12.5%),
#                            ref outside ids, count and not-found errors (200), no database -> builds-error (200),
#                            French texts and +14,3 % format.
#   compare.browser.test.ts  (browser) the language switch keeps ids and ref; the best cell has an icon and a border.
#
# "make test passes from a clean checkout" is covered by us-8/CI.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

export PRICE_CACHE_SECONDS=0
export STALE_AFTER_HOURS=6
make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  start_app COMPARE_URL "$DATABASE_URL" || true
fi
start_app NODB_URL "postgres://nobody:nobody@127.0.0.1:$(free_port)/none" || true

bun test --timeout 60000 ./tests/acceptance/us-127/compare.test.ts ./tests/acceptance/us-127/compare.browser.test.ts
