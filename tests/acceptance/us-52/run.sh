#!/usr/bin/env bash
# Acceptance tests for #52: "Build the SVG LineChart and the gold price page".
#   chart.test.ts         scaleLinear, linePath, timeTicks of src/lib/ui/chart.ts; package.json has no chart library
#   gold-page.test.ts     HTTP: /en/market/gold's screen-reader table (48 recent points; 24h, 30d, invalid → 7d),
#                         server=west cookie, empty state en/fr and the French title
#   gold-browser.test.ts  (browser) one chart line + price axis labels, period select + lang switch, market gold link
# Contracts beyond the story's test ids, read by tests/acceptance/support/gold.ts:
#   - the screen-reader table is the first <table> after the `market-gold-chart` element's opening tag, one row per
#     point (rows of <tbody>, or rows holding a <td>);
#   - a series line is an SVG <path> in `market-gold-chart` with more than 2 `L` segments (axes and ticks have fewer);
#   - `market-period-select` is a <select> whose option values are 24h, 7d, 30d;
#   - the empty-state text is a `market_` catalog message whose key mentions gold and empty; the page title is the
#     page's <h1>, a `market_` message whose key mentions gold.
# Gold rows are seeded with SQL; the app is started directly (`bun build/index.js`), not through a container.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the app tests will fail"

unset DEFAULT_SERVER

if start_test_db; then
  start_app BASE_URL "$DATABASE_URL" || true
fi

bun test --timeout 60000 ./tests/acceptance/us-52/chart.test.ts ./tests/acceptance/us-52/gold-page.test.ts ./tests/acceptance/us-52/gold-browser.test.ts
rc=$?
make i18n || rc=1
exit $rc
