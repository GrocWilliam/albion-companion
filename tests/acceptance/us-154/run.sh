#!/usr/bin/env bash
# Acceptance tests for #154: "Test the compare-builds journey end to end".
#
#   journey.browser.test.ts  (browser, 1280x800, EN, empty localStorage, seedE2e db + built app) the journey: save
#                            Journey A (slugA, share link), Journey B at quality 3 (slugB != slugA), the saved list,
#                            the comparison (A reference, B's item power higher, "+..." and "%" diff, best mark), the
#                            switch to FR keeping the ids, and no request outside 127.0.0.1.
#   e2e-file.test.ts         tests/e2e/journey-compare.e2e.test.ts exists, uses seedE2e, names no foreign host, and
#                            `bun test` on it passes (it runs the seed and a browser: takes a minute or two).
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

bun test --timeout 180000 ./tests/acceptance/us-154/journey.browser.test.ts ./tests/acceptance/us-154/e2e-file.test.ts
