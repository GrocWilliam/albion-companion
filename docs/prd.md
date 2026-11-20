# Albion Companion — Product

## Problem

Albion Online players compose builds, trade across cities and craft for profit with scattered tools. Albion Companion is one web application for three needs: composing and comparing builds, tracking prices city by city, and planning a craft with its profitability. All data comes from public sources; the application never interacts with the game client.

## Users

Albion Online players, anonymous (no accounts in v1), in English or French, on desktop or mobile.

## Goals (v1)

- Compare up to 4 builds side by side, with stat differences against a reference build.
- Show, for any tracked item, the current price in each city and its history, with the age of each data point.
- Compute the profit of a craft (per batch, per unit, as a margin %) from market prices, flagging stale prices.
- Never exceed the public quotas of the consumed APIs.

## Non-goals (v1)

- Any access to the game client: memory reading, network capture, a custom market scanner.
- User accounts, authentication, private builds.
- Price alerts, Discord bot.
- Killboard and PvP statistics (v2 candidate).
- Native mobile app.
- A light theme.

## Data sources

| Source | Usage | Constraints |
| --- | --- | --- |
| AODP API (`europe` / `west` / `east.albion-online-data.com`) | Current prices, histories, chart data, gold price | 180 req/min and 300 req/5 min; gzip requested; player-fed data |
| ao-bin-dumps (github.com/ao-data/ao-bin-dumps) | Items, recipes, stats, localization from the game files | Sparsely documented: fields are documented in `docs/dumps.md` as they are adopted |
| Official render service (`https://render.albiononline.com/v1/item/<id>.png`) | Item icons | Loaded by the browser, never copied into the database |
| Official gameinfo API | Killboard | Out of v1 |

- Item identifiers follow the AODP format (`T4_BAG`, `T5_MAIN_SWORD@2`: tier, name, optional enchantment). `items.item_id` is the join key across all sources.
- The application credits the Albion Online Data Project and states it is not affiliated with Sandbox Interactive (footer and `/about`).

## Features

Module ids refer to `docs/architecture.md`.

### MVP

- `catalog`: item and recipe catalog imported from the dumps; item search by name, tier, enchantment, category; item sheet with icon and recipe.
- `shell`: EN/FR UI with a switcher, locale-prefixed routes, epic dark theme, home, `/about`, health endpoints.
- `market`:
  - M1 Collection: the collector polls AODP for watchlist items, batching identifiers, one `price_snapshots` row per item, city and quality per pass; also histories (1 h, 6 h, 24 h) and the gold price.
  - M2 Price table: per city, min sell price, max buy price and the age of each; older than the staleness threshold = stale.
  - M3 History: line chart per city over a chosen period and step (1 h, 6 h, 24 h), traded volume on the same screen.
  - M4 City comparison: ranking of price gaps between cities for an item or category, with the buy-and-resell margin after taxes.
  - M5 Watchlist: add or remove tracked items; items used by crafting and builds are added automatically with normal priority.
  - M6 Gold price curve over the chosen period.
- `crafting`:
  - C1 Simple calculation: resource cost, fees, net revenue, profit per batch, per unit and margin %.
  - C2 Crafting chain: for intermediates (refined resources) the user chooses buy or craft; recursive calculation; the full tree is displayed.
  - C3 Shopping list: raw resources for N batches, with cost per purchase city.
  - C4 Ranking: crafts of a category ranked by profit or margin for a crafting city.
  - C5 Reliability: every result flags stale prices and low-volume items; a result on stale data carries a visible warning.
  - C6 Transparency: the result shows the constants version and the date of each price used.
- `builds`:
  - B1 Composition: ten slots (main hand, off hand, head, armor, shoes, cape, bag, mount, food, potion); each slot accepts only its category; search by tier, enchantment, name.
  - B2 Each chosen item carries tier, enchantment and quality; their effect applies to stats.
  - B3 Stats: every stat retained from the dumps, grouped by theme, plus item power (IP).
  - B4 Comparison: 2 to 4 builds in columns; one is the reference; the others show absolute and relative differences per row; the best value per row is highlighted.
  - B5 Cost: sum of the items' prices in the chosen city; an item without a recent price is flagged and excluded, and the total displays as partial.
  - B6 Sharing: a build is saved under a slug; opening its link reloads it identically.
- Game server selection: Europe by default; Americas (`west`) and Asia (`east`) selectable.

### Later (v2 candidates)

Accounts and private builds, price alerts, killboard.

## MVP journey

1. The visitor lands on `/` and is redirected to `/en` or `/fr` from `Accept-Language`.
2. Home shows the three modules (Armory, Trade Routes, Forge) and the data freshness.
3. Trade Routes: search an item, open its page, read prices per city with their age and the history chart.
4. Forge: pick an item, batches, cities and options; read the profit, the warnings and the crafting tree; copy the URL to share the exact view.
5. Armory: compose a build, save it, compare it with up to 3 others, share the link.

## Business rules

- Every price stores and displays its date. Default staleness threshold: 6 hours (`STALE_AFTER_HOURS`).
- Crafting profit is computed by a pure module. Terms: `q_i` quantity of resource i, `P_i` its price, `r` the resource return rate (city, focus, bonuses), `t_market` the sales tax, `f_station` the station fee. `r`, `t_market` and `f_station` come from `game_constants`, never hard-coded.
  - resource cost = Σ q_i × P_i × (1 − r)
  - net revenue = sell price × (1 − t_market) − f_station
  - profit per batch = net revenue × output quantity − resource cost; per unit = profit / output quantity; margin % = profit / resource cost × 100
  - Exact fee and setup-fee semantics are taken from the official wiki and documented with the constants (`crafting` spec).
- Game constants are data: they change with patches; each calculation states the constants version (`effective_from`) it used.
- Same inputs and same constants version give identical results.
- Item names come from the dumps in the active locale, English when the French name is missing.

## Data kept

Reference data (items, recipes, locations, game constants), price snapshots and histories, shared builds, the watchlist. No personal data. Retention: raw snapshots 14 days, then aggregated hourly and kept 12 months.

## Success criteria

- Given a tracked item, its market page shows each city's price with its age; data older than the threshold is marked stale.
- Given a craft where a resource price is stale, the result comes with a warning and that price's date.
- Given the same inputs and constants version, two craft calculations give identical results.
- Given an intermediate marked "craft", its cost is that of its own recipe, not its market price.
- Given 4 builds, the comparison shows each row's difference from the reference and highlights the best value.
- Given a build with an item without a recent price, its cost shows as partial.
- Given a collector running 10 minutes, requests to AODP never exceed the configured cap.
- Given AODP unavailable, a price page shows the latest data, marked stale, with no error.
- Switching EN → FR on any page reloads it in French with the same filters and state, with no English UI string left.
- CI fails when `en` and `fr` message files do not have exactly the same keys.
- Every text/background pair of the theme passes AA contrast.
