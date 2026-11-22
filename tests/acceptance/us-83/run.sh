#!/usr/bin/env bash
# Acceptance tests for #83: "Pure craft calculator: profit, fees, return rates, shopping list and warnings".
#
# evaluateCraft of src/lib/calc/craft.ts is a pure function: the tests import it and call it directly with data built
# from the story's hand-computed case (tests/acceptance/support/craft.ts). No server, no database, no browser, no
# network, so nothing is built (FORGE_PREBUILT is irrelevant).
#
#   craft.test.ts      every calculation criterion, the errors and the purity checks
#   toolchain.test.ts  make test passes from a clean checkout (takes minutes)
#
# Run from anywhere: bash tests/acceptance/us-83/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test \
  ./tests/acceptance/us-83/craft.test.ts \
  ./tests/acceptance/us-83/toolchain.test.ts
