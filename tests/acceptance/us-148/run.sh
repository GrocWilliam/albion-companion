#!/usr/bin/env bash
# Acceptance tests for #148: withPick(state, null), Escape closing the slot search, the keyboard walk of the Armory
# pages (seedE2e app), and the shape of tests/e2e/keyboard.e2e.test.ts. "bun test tests/e2e passes" and "make test
# passes" are checked by CI's own make test job; here only the keyboard and a11y e2e files are run.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the browser tests will fail"
export FORGE_PREBUILT=1
rc=0
bun test --timeout 60000 ./tests/acceptance/us-148/keyboard.test.ts || rc=1
if [ -f tests/e2e/keyboard.e2e.test.ts ]; then
  bun test --timeout 240000 ./tests/e2e/keyboard.e2e.test.ts || rc=1
fi
bun test --timeout 240000 ./tests/e2e/a11y.e2e.test.ts || rc=1
exit $rc
