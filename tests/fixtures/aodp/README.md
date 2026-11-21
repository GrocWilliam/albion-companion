# AODP fixtures

These files are **hand-written** in the exact shape of the Albion Online Data Project API: the developer
environment had no network, so they were not recorded. To record real ones, use curl against
`https://europe.albion-online-data.com/api/v2/stats/...` for `T4_BAG`, `T5_MAIN_SWORD` and `T4_PLANKS`
(`prices/<ids>.json`, `history/<ids>.json?time-scale=1|6|24`, `gold.json?count=30`).

- `prices.json`: T4_BAG in the 8 cities with several qualities, plus T5_MAIN_SWORD and T4_PLANKS; includes `0` prices and `0001-01-01T00:00:00` dates.
- `history-1.json`, `history-6.json`, `history-24.json`: history per time scale.
- `gold.json`: 30 gold points (`price`, `timestamp` without zone = UTC).
- `empty.json`: `[]`.

`T4_PLANKS` is not in `tests/fixtures/dumps` on purpose (unknown ids).
