#!/usr/bin/env bash
# Acceptance tests for #152: ornaments, PageHeading and the Trade Routes map background.
#   ornaments.test.ts  source scan of the ornaments, h1 + decorative SVG on the 12 pages and the 404, map on routes
#                      only, computed colours/box with and without the map, scroll card corners, axe.
# The remaining criteria run the existing suites below. "make test passes" is checked by CI's own job.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed"
build_app || echo "make build failed: the seed tests will fail"
export FORGE_PREBUILT=1
rc=0
bun test --timeout 60000 ./tests/acceptance/us-152/ornaments.test.ts || rc=1
bun test src/lib/ui/contrast-usage.test.ts || rc=1
bash tests/acceptance/us-5/run.sh || { echo "frozen us-5 failed"; rc=1; }
# keyboard.e2e.test.ts is run when the repository has it (it may not exist yet).
e2e=()
for f in a11y keyboard motion; do [ -f "tests/e2e/$f.e2e.test.ts" ] && e2e+=("./tests/e2e/$f.e2e.test.ts"); done
bun test --timeout 240000 "${e2e[@]}" || rc=1
for s in 7 15 117 127; do
  bash tests/acceptance/us-$s/run.sh || { echo "frozen us-$s failed"; rc=1; }
done
exit $rc
