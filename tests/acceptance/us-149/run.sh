#!/usr/bin/env bash
# Acceptance tests for #149: keyboard walks (Tab order, ember focus ring, Enter/Space) of home, about, market, gold,
# Trade Routes, item sheet, Forge and ranking on a seedE2e app at 1280x800 EN; tests/e2e/keyboard.e2e.test.ts exists
# and passes with a11y.e2e.test.ts. `bun test tests/e2e` as a whole is part of make test (CI job), not rerun here.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the browser tests will fail"
export FORGE_PREBUILT=1
rc=0
bun test --timeout 60000 ./tests/acceptance/us-149/keyboard.test.ts || rc=1
if [ -f tests/e2e/keyboard.e2e.test.ts ]; then
  bun test --timeout 240000 tests/e2e/keyboard.e2e.test.ts || rc=1
else
  echo "tests/e2e/keyboard.e2e.test.ts is missing"; rc=1
fi
bun test --timeout 240000 tests/e2e/a11y.e2e.test.ts || rc=1
exit $rc
