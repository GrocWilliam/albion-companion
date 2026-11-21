#!/usr/bin/env bash
# Acceptance tests for #40: "Write the market architecture into docs/architecture.md".
#
# Documentation only: the checks read docs/architecture.md and CLAUDE.md. No server, browser or build of this app.
# Criteria:
#  1. Data model table has the gold_prices row.
#  2. Configuration table has the PRICE_CACHE_SECONDS, AODP_MAX_PER_5MIN, COLLECTOR_PASSES, COLLECTOR_CLOCK_SCALE and
#     COLLECTOR_ENABLED rows, and the AODP_MAX_RPM row is unchanged.
#  3. Dependency rules contain the sole-writer sentence and the item sheet history-chart exception.
#  4. The layout block lists cache.ts, rate-limit.ts, request.ts, age.ts and the collector internal packages.
#  5. The data_runs row names the collector stats; Deployment says the collector starts with COLLECTOR_ENABLED=1
#     and the web app keeps running if it exits.
#  6. us-2 and us-3 run.sh still exit 0 (run by earlier-stories.test.ts, which takes a few minutes: make test).
#  7. CLAUDE.md still links docs/architecture.md.
#
#   docs.test.ts             criteria 1-5 and 7
#   earlier-stories.test.ts  criterion 6
#
# Run from anywhere: bash tests/acceptance/us-40/run.sh

cd "$(dirname "$0")/../../.." || exit 1

exec bun test \
  ./tests/acceptance/us-40/docs.test.ts \
  ./tests/acceptance/us-40/earlier-stories.test.ts
