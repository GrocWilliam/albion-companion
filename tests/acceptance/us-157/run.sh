#!/usr/bin/env bash
# Acceptance tests for #157: "Map every success criterion to a passing test in docs/acceptance.md".
#   doc.test.ts       the document (one row per prd success criterion, files and test names resolve, CLAUDE.md link,
#                     make unit covers scripts/), checkAcceptanceDoc on a missing row and a wrong test name, and
#                     `bun test scripts/acceptance-doc.test.ts`
#   criteria.test.ts  (browser) on a seedE2e app: stale price page without error (app started with a tiny
#                     STALE_AFTER_HOURS), the 12 PAGES switched EN -> FR keep their query with no English-only catalog
#                     string left; both rows of docs/acceptance.md name a test that passes
# No network, no Docker.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh
make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the tests will fail"
export FORGE_PREBUILT=1
bun test --timeout 300000 ./tests/acceptance/us-157/doc.test.ts ./tests/acceptance/us-157/criteria.test.ts
