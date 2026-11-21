#!/usr/bin/env bash
# Acceptance tests for #16: "Build the About page with sources, credits and the constants version".
#
# Criteria (the story's acceptance list):
#   1. Given an empty game_constants, GET /en/about: 200; shows "Game constants: none loaded", the non-affiliation
#      notice, "Market data by the Albion Online Data Project", and links to albion-online-data.com,
#      ao-bin-dumps and render.albiononline.com.                                    about.test.ts + browser.test.ts
#   2. Given an empty game_constants, GET /fr/about: shows "Constantes du jeu : aucune chargée" and the French notice.
#                                                                                   browser.test.ts (+ about.test.ts 200)
#   3. Given game_constants rows effective 2026-01-15 and 2026-06-01, GET /en/about shows "Game constants: 2026-06-01";
#      getConstantsVersion(db) returns 2026-06-01, and null on an empty table.      browser.test.ts, about.test.ts
#   4. (browser) Given /en, clicking the footer About link goes to /en/about.      browser.test.ts
#
# A migrated PostgreSQL 16 database from `bun scripts/test-db.ts serve` (DATABASE_URL), the built app on a free port
# (BASE_URL), and a headless Chromium through $PLAYWRIGHT_DIR and $CHROMIUM_PATH for the browser tests. The tests
# never reach the network. Builds unless FORGE_PREBUILT is set.
#
# Run from anywhere: bash tests/acceptance/us-16/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the HTTP tests will fail"
start_test_db || true
if [ -n "${DATABASE_URL:-}" ]; then
  make migrate >/dev/null 2>&1 || echo "make migrate failed"
  [ -f build/index.js ] && { start_app BASE_URL "$DATABASE_URL" || true; }
fi

# The page timeouts (5 s, set in support/browser.ts) decide a failing browser test; bun's 5 s default would cut it short.
bun test --timeout 30000 ./tests/acceptance/us-16/about.test.ts ./tests/acceptance/us-16/browser.test.ts
