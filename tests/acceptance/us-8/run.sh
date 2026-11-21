#!/usr/bin/env bash
# Acceptance tests for #8: "Build the dump fixture, document the dump fields and write the pure dump parser".
#
# Tests run with `bun test`. No server, browser, database or build: the criteria are about the pure functions
# normalizeSearch (src/lib/text.ts) and parseDumps (importer/parse.ts) run on the committed fixture
# tests/fixtures/dumps/, about docs/dumps.md, and about make test (run in a clean temp copy of the working tree).
# Nothing here calls the network.
#
#   text.test.ts       normalizeSearch
#   parse.test.ts      parseDumps on the fixture and on variations of it (no FR-FR, missing resource)
#   docs.test.ts       docs/dumps.md
#   toolchain.test.ts  make test on a clean checkout
#
# Run from anywhere: bash tests/acceptance/us-8/run.sh

cd "$(dirname "$0")/../../.." || exit 1

make deps || echo "make deps failed: the tests needing dependencies will fail"

exec bun test \
  ./tests/acceptance/us-8/text.test.ts \
  ./tests/acceptance/us-8/parse.test.ts \
  ./tests/acceptance/us-8/docs.test.ts \
  ./tests/acceptance/us-8/toolchain.test.ts
