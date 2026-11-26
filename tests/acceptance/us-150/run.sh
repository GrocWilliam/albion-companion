#!/usr/bin/env bash
# Acceptance tests for #150: "Stop every transition and animation under reduced motion".
#
#   browser.test.ts   (browser, seedE2e db + built app) under reduced motion: longMotions is [] on each of the 12 PAGES
#                     after load and after focusing header-nav-market, and on /en/market while hovering
#                     market-search-submit; /en/market/T4_BAG's history skeleton has no running animation while its
#                     request is held; with no preference the hover keeps a transition.
#   static.test.ts    every class list of src/**/*.svelte and src/app.html with a transition or animate- utility has its
#                     motion-reduce counterpart; src/app.css has no * rule and no prefers-reduced-motion block.
#   e2e-file.test.ts  tests/e2e/motion.e2e.test.ts exists and `bun test` on it passes after make build.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

bun test --timeout 240000 ./tests/acceptance/us-150/browser.test.ts ./tests/acceptance/us-150/static.test.ts ./tests/acceptance/us-150/e2e-file.test.ts
