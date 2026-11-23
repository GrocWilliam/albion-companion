#!/usr/bin/env bash
# Acceptance tests for #102: "Document the ranking and city price gaps in docs/architecture.md".
#
# Documentation only: docs.test.ts reads docs/architecture.md (no server, browser or network). Criteria:
#  1. Shape and layout: the three new lines (crafting/ranking.ts, market/gaps.ts, shell/constants.ts) word for word;
#     ranking.ts right after the crafting/ line.
#  2. Shape and layout: exactly one scripts/ line, the new one (old text gone).
#  3. Dependency rules: the three new bullets, word for word.
#  4. Interfaces: the three new bullets, word for word.
#  5. Testing: the make load bullet, word for word.
#  6. The frozen acceptance tests us-3, us-40, us-81 and us-87 pass unchanged (frozen.test.ts, takes minutes).
#  7. make test passes from a clean checkout (toolchain.test.ts, takes minutes).
#
#   docs.test.ts       criteria 1-5
#   frozen.test.ts     criterion 6
#   toolchain.test.ts  criterion 7
#
# Run from anywhere: bash tests/acceptance/us-102/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test \
  ./tests/acceptance/us-102/docs.test.ts \
  ./tests/acceptance/us-102/frozen.test.ts \
  ./tests/acceptance/us-102/toolchain.test.ts
