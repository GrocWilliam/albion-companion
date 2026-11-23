#!/usr/bin/env bash
# Acceptance tests for #125: "Armory editor: slots, slot search, quality and live sheet".
#
#   editor.test.ts          HTTP on the imported fixture: empty editor (10 slots, no results); slot search by slot,
#                           tier, empty state, result links (fill the slot, drop pick/pq/ptier/pench, a two-handed main
#                           hand drops offhand); filled slots with names, item power 730, stat rows and the base-quality
#                           note; two-handed off hand disabled with its note; invalid params dropped; cost 12,000 with
#                           partial and excluded bag; Martlock with no prices excludes both; French texts; no database
#                           -> 200 with builds-error.
#   editor.browser.test.ts  (browser) quality select to 5 -> mainhand=T4_MAIN_SWORD:5 and item power 800.
#
# "make test passes" is covered by us-8's toolchain test and CI.
# The app runs with PRICE_CACHE_SECONDS=0 so prices seeded between tests are seen. "No database" is a second app whose
# DATABASE_URL points at a closed local port.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

export PRICE_CACHE_SECONDS=0
export STALE_AFTER_HOURS=6
make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

if start_test_db; then
  start_app EDITOR_URL "$DATABASE_URL" || true
fi
start_app NODB_URL "postgres://nobody:nobody@127.0.0.1:$(free_port)/none" || true

bun test --timeout 60000 ./tests/acceptance/us-125/editor.test.ts ./tests/acceptance/us-125/editor.browser.test.ts
