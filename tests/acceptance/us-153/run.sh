#!/usr/bin/env bash
# Acceptance tests for #153: "Give /market an error panel and /builds/compare an empty state, and test the screen states".
#
#   states.test.ts      seedE2e app + app on a closed-port DATABASE_URL: /market error (EN/FR, 200, search input, no
#                       market-empty) and empty; /builds/compare empty (EN/FR, link) and the unchanged errors; builds-error
#                       and craft-error with the form; craft-empty; (browser) axe on the six states.
#   e2e-file.test.ts    tests/e2e/states.e2e.test.ts exists, names the states, stays on 127.0.0.1 and passes.
#   i18n.test.ts        bun scripts/check-i18n.ts passes; the two new messages are in both catalogs.
# The updated us-127 test is run by us-127/run.sh.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

bun test --timeout 240000 ./tests/acceptance/us-153/states.test.ts ./tests/acceptance/us-153/e2e-file.test.ts ./tests/acceptance/us-153/i18n.test.ts
