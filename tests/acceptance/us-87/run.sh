#!/usr/bin/env bash
# Acceptance tests for #87: "Design the Forge calculator page in docs/ui.md".
#
# Documentation only: docs.test.ts reads docs/ui.md (no server, browser or network). toolchain.test.ts runs make test on
# a clean copy of the checkout (takes minutes). Criteria:
#  1. docs/ui.md: a section whose heading contains Forge and craft, describing /<lang>/craft.
#  2. docs/ui.md: the 11 query parameters named.
#  3. docs/ui.md: the states listed (no item, candidates, no match, success, stale banner, error with crimson panel).
#  4. docs/ui.md: each of the 18 Forge test ids in the Test ids section (and the Forge line, in story order).
#  5. docs/ui.md: craft-coming-soon kept with "retired" on its line; builds-coming-soon kept; the /craft row kept.
#  6. make test passes from a clean checkout.
#
#   docs.test.ts       criteria 1-5
#   toolchain.test.ts  criterion 6
#
# Run from anywhere: bash tests/acceptance/us-87/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test \
  ./tests/acceptance/us-87/docs.test.ts \
  ./tests/acceptance/us-87/toolchain.test.ts
