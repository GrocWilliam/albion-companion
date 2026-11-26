#!/usr/bin/env bash
# Acceptance tests for #145: axe passes on home, about, market (results + watchlist, empty), gold, Trade Routes and the
# item sheet, in EN and FR, on the seeded app; <html lang> and <title> over HTTP; tests/e2e/a11y.e2e.test.ts exists,
# calls runAxe and passes. The frozen us-2..us-127 tests are run by CI itself (not repeated here).
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the browser tests will fail"
export FORGE_PREBUILT=1

rc=0
bun test --timeout 60000 ./tests/acceptance/us-145/a11y.test.ts || rc=1
if [ -f tests/e2e/a11y.e2e.test.ts ]; then
  bun test --timeout 180000 tests/e2e/a11y.e2e.test.ts || rc=1
else
  echo "tests/e2e/a11y.e2e.test.ts is missing"; rc=1
fi
exit $rc
