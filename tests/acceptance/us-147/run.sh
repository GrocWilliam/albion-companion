#!/usr/bin/env bash
# Acceptance tests for #147: axe on the Armory pages (EN/FR) on a seedE2e app, the a11y e2e file covering them, and the
# frozen builds stories (us-117 to us-127) still passing.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the seed tests will fail"
export FORGE_PREBUILT=1
rc=0
bun test --timeout 60000 ./tests/acceptance/us-147/a11y-builds.test.ts || rc=1
# The e2e file itself must pass (it is part of `bun test tests/e2e`).
bun test --timeout 240000 ./tests/e2e/a11y.e2e.test.ts || rc=1
for s in 117 118 119 120 121 122 123 124 125 126 127; do
  bash tests/acceptance/us-$s/run.sh || { echo "frozen us-$s failed"; rc=1; }
done
exit $rc
