# Acceptance

Each success criterion of [prd.md](prd.md) maps to a test that proves it. `scripts/acceptance-doc.test.ts` (run by
`make unit`) checks that every criterion has exactly one row, that the file exists and that the test name is in it
(a bun `test('<name>'` title, a Go `func <Name>(` or a `check "<name>"` line of a `run.sh`).

| Criterion | Test file | Test name |
| --- | --- | --- |
| Given a tracked item, its market page shows each city's price with its age; data older than the threshold is marked stale. | tests/acceptance/us-51/item-prices.test.ts | answers 200 with 8 rows in city order, prices with separators and two "12 min ago" ages |
| Given a craft where a resource price is stale, the result comes with a warning and that price's date. | tests/acceptance/us-86/evaluate.test.ts | given the T4_CLOTH Martlock snapshot dated 8 h ago, warnings has stale_price with that date and stale is true |
| Given the same inputs and constants version, two craft calculations give identical results. | tests/acceptance/us-84/craft-chain.test.ts | when evaluated twice, then the results are deep-equal |
| Given an intermediate marked "craft", its cost is that of its own recipe, not its market price. | tests/acceptance/us-84/craft-chain.test.ts | then I is crafted with no price and unitCost 84.8, child X 6.784 at return rate 0.152 |
| Given 4 builds, the comparison shows each row's difference from the reference and highlights the best value. | tests/acceptance/us-127/compare.test.ts | every stat row has a diff on each of b, c, d that has the stat (and a none), and one best cell at least |
| Given a build with an item without a recent price, its cost shows as partial. | tests/acceptance/us-123/build-sheet.test.ts | a missing price: total 12000, partial, sword priced and included, bag null and excluded |
| Given a collector running 10 minutes, requests to AODP never exceed the configured cap. | collector/internal/limit/limit_test.go | TestLimiterPer5Min |
| Given AODP unavailable, a price page shows the latest data, marked stale, with no error. | tests/e2e/criteria.e2e.test.ts | a price page with every price stale answers 200, marks each price Stale with its age and shows no error |
| Switching EN → FR on any page reloads it in French with the same filters and state, with no English UI string left. | tests/e2e/criteria.e2e.test.ts | each of the 12 pages keeps its query in French and shows no English-only catalog string |
| CI fails when `en` and `fr` message files do not have exactly the same keys. | scripts/check-i18n.test.ts | exits 1 and names the missing key |
| Every text/background pair of the theme passes AA contrast. | src/lib/ui/contrast-usage.test.ts | every registered pair of the theme passes AA |
