#!/usr/bin/env bash
# Acceptance tests for #53: "Show the price history chart on the item sheet".
#   history-chart.test.ts  HTTP + (browser): no points in the SSR HTML, history request (item/quality/scale/from/to,
#                          defaults and invalid fallbacks), 2 lines + legend toggle, volume bars + sr-only table,
#                          period/scale selectors, empty state en/fr, 500 → error panel with 8 price rows,
#                          language switch keeping the query; package.json without a chart library; make i18n.
# Contracts beyond the story's test ids (read by tests/acceptance/support/history-chart.ts):
#   - `market-history-chart` stays in the page in every state (skeleton, chart, empty state, error panel);
#   - series lines are SVG <path>s with more than 2 `L`; volume bars are <rect>s with a non-zero box in its <svg>;
#   - the legend entries are <button>s inside it named exactly with the city; the sr-only table is its first <table>
#     (rows in <tbody>, headers <th>);
#   - the empty state / error texts are `market_` messages whose key mentions history and empty / error
#     (the error one may have a {placeholder} for the code); `market-period-select` values 24h|7d|30d,
#     `market-scale-select` values 1|6|24.
# Rows are seeded with SQL; the app is started directly (`bun build/index.js`), not through a container.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

unset DEFAULT_SERVER
if start_test_db; then
  PRICE_CACHE_SECONDS=0 start_app BASE_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-53/history-chart.test.ts
rc=$?
make i18n || rc=1
exit $rc
