#!/usr/bin/env bash
# Acceptance tests for #3: "Set up the SvelteKit skeleton, toolchain and make test".
#
# Tests run with `bun test` (the story's test runner). No server or browser: the criteria are about make targets,
# files, and the parseConfig function. make test / make build / make lint run in a clean temp copy of the working
# tree, so this script builds nothing in the checkout and FORGE_PREBUILT changes nothing here.
#
#   config.test.ts     parseConfig defaults, overrides, invalid values
#   docs.test.ts       docs/architecture.md and CLAUDE.md
#   toolchain.test.ts  make test (clean checkout, no .cache/go), make build, make lint, package.json, tsconfig.json
#
# Run from anywhere: bash tests/acceptance/us-3/run.sh

cd "$(dirname "$0")/../../.." || exit 1

# parseConfig and tsconfig.json are read through the project's own dependencies (zod, typescript).
make deps || echo "make deps failed: the tests needing dependencies will fail"

# config.test.ts checks `config` against an environment that sets none of the variables.
exec env -u DATABASE_URL -u PORT -u DEFAULT_SERVER -u STALE_AFTER_HOURS -u DUMPS_DIR \
  bun test \
  ./tests/acceptance/us-3/config.test.ts \
  ./tests/acceptance/us-3/docs.test.ts \
  ./tests/acceptance/us-3/toolchain.test.ts
