#!/usr/bin/env bash
# Acceptance tests for #146: "Pass axe on the Forge and ranking pages in EN and FR".
#
#   axe-craft.browser.test.ts  (browser, 1280x800, seedE2e db + built app) runAxe finds zero violations on /en|fr/craft,
#                              the summary/tree/shopping-list view, ?item=bag, ?item=zzzz, /en|fr/craft/ranking (form and
#                              seeded category), and /en/craft?item=T4_BAG with a closed-port DATABASE_URL (craft-error).
#   e2e-file.test.ts           tests/e2e/a11y.e2e.test.ts covers both pages in en and fr; `bun test tests/e2e` passes.
# The frozen crafting stories (us-83..us-107, ranking) are run by CI on their own.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

bun test --timeout 240000 ./tests/acceptance/us-146/axe-craft.browser.test.ts ./tests/acceptance/us-146/e2e-file.test.ts
