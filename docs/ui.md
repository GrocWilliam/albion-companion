# Albion Companion — UI

## Direction: epic adventure

An adventurer's war room: iron and stone surfaces, parchment scrolls, torch-gold accents. Atmosphere lives in the chrome (header, panels, headings, empty states); data tables stay dense, flat and readable. One dark theme, no light mode.

| Module | Name EN / FR | Metaphor |
| --- | --- | --- |
| Builds | Armory / Armurerie | Item slots as rune-framed sockets on a stone rack; a build sheet reads like a parchment scroll |
| Market | Trade Routes / Routes marchandes | Cities as nodes on a hand-drawn map; price gaps as routes between them |
| Crafting | Forge / Forge | A ledger on an anvil: costs go in, profit comes out |

## Tokens (Tailwind theme `colors`)

| Token | Role | Value |
| --- | --- | --- |
| ink | Page background | #14110F |
| iron | Panels and tables | #25232A |
| parchment | Primary text, scroll cards | #E9DDC1 |
| gold | Headings, primary buttons, accents | #D4A73A |
| ember | Focus ring, hover glow | #E07B39 |
| emerald | Profit, fresh data | #3FA77A |
| crimson | Loss, errors | #E5645F |
| mist | Secondary text, links | #8FA6BF |

Every text/background pair used must pass WCAG AA (4.5:1 normal text, 3:1 large text); `src/lib/ui/contrast-pairs.ts` is the registry of approved pairs, and `src/lib/ui/contrast-usage.test.ts` extracts every pair the sources use (`extractColorPairs` of `color-pairs.ts`, text opacity blended over the background) and fails on a pair that is not listed or below AA.

- Type: Cinzel (display, headings) and Inter (body, data, `font-variant-numeric: tabular-nums` for prices), both OFL, self-hosted through `@fontsource/cinzel` and `@fontsource-variable/inter`, bundled by Vite. Scale: 12, 14, 16, 20, 24, 32 px.
- Spacing: Tailwind default 4 px scale. Radius: 2 px (iron), 6 px (cards).
- Breakpoints: Tailwind defaults; layout is single column under `md` (768 px), max content width 1280 px.

## Navigation

Header: logo (home link), Armory, Trade Routes, Forge, server selector (Europe / Americas / Asia), language switcher (EN / FR). Footer: AODP credit, non-affiliation notice, link to About. Every page lives under `/<lang>/`.

Armory links to `/<lang>/builds`, Trade Routes to `/<lang>/market`, Forge to `/<lang>/craft`. Server selector values: `europe` (Europe), `west` (Americas), `east` (Asia).

## Pages

| Route (under `/<lang>`) | Content | Spec |
| --- | --- | --- |
| `/` | Three module cards, data freshness indicator, recently viewed items (localStorage) | foundation |
| `/about` | Sources, AODP credit, non-affiliation notice, constants version | foundation |
| `/market` | Item search; later watchlist and city comparison | foundation, market |
| `/market/gold` | Gold price curve over a period (`?period=` 24h, 7d or 30d; default 7d), linked from `/market` | market |
| `/market/routes` | Trade routes: city price gaps for an item or category, linked from `/market` | market |
| `/market/[itemId]` | Item sheet (icon, names, tier, recipe); later prices and history | foundation, market |
| `/craft`, `/craft/ranking` | Craft calculator, ranking | crafting |
| `/builds` | Saved builds of this browser (localStorage), New build button | builds |
| `/builds/new` | Armory editor: 10 slots, slot search, quality, name, sheet, Save and share | builds |
| `/builds/[slug]` | Saved build (read-only), its sheet, share link, edit link | builds |
| `/builds/compare` | 2 to 4 builds in columns against a reference | builds |

## Shared components (`src/lib/ui`, Tailwind utilities only)

Button (primary gold, secondary iron, ghost), Card (iron, parchment "scroll" variant), Badge (tier, quality, stale, fresh), ItemSlot (rune-framed socket with icon), Table (sortable, sticky header, keyboard focusable headers), Divider (ornamental SVG), EmptyState, Freshness ("12 min ago", stale variant faded "fog" with icon), Price (silver with locale separators). Armory: BuildSlot (slot socket, a link or disabled), SlotSearch (GET form + result links), BuildSheet (parchment sheet: item power, stats by theme, cost in a city). LineChart (our own SVG, never a chart library; pure helpers in `chart.ts`: one path per visible series, time and value axis ticks, optional volume bars under the lines on the same time axis, a legend whose buttons toggle series in local state, and an `sr-only` table listing every point; all labels and formatters are props). Custom CSS limited to `@font-face`.

PageHeading (the page title, an h1 with the ornamental divider and corner flourishes; every page uses it). Ornaments in `src/lib/ui/ornaments/` (Flourish, Corner, MapBackground): original inline SVG, CC0, `aria-hidden`; Card's scroll variant carries the corners; `/market/routes` has a faint hand-drawn map background.

## Screen states

Every data screen has: loading (skeleton), empty (EmptyState with a themed line), error (crimson panel with the translated error code), success. Stale data: faded with an icon and its age.

- `/market`: database error → crimson panel `market-error` (status 200); no result → `market-empty`.
- `/builds/compare` with no `ids` parameter → EmptyState `compare-empty` with a link to `/<lang>/builds`; a wrong number of ids, a malformed id or an unknown slug → `compare-error`.

## Rules

- Quality tiers use distinct border styles, not colour alone. Profit/loss use sign, colour and icon together.
- Ornaments are original or open-licensed SVG; the only game-derived images are item icons from the render service. No game logos or artwork.
- Motion: hover glow and panel reveal only, disabled under `prefers-reduced-motion`.
- Keyboard: all controls reachable; visible ember focus ring; touch targets ≥ 44 px.
- No hard-coded UI string: every text is a Paraglide message with a flat key namespaced by prefix: `common_`, `market_`, `craft_`, `builds_`, game terms `glossary_` (e.g. `common_nav_armory`, `glossary_category_<id>`).
- `data-testid` naming: kebab-case `<page>-<element>` (e.g. `market-search-input`, `header-lang-switch`).
- Reduced motion: every `transition-*`/`animate-*` utility has a `motion-reduce:` counterpart, so nothing moves under `prefers-reduced-motion: reduce`.
- Popups that are not a native `<select>` (the Armory slot search) close on Escape and return focus to the control that opened them.

## Forge (craft calculator)

Page `/<lang>/craft`, the Forge ledger: costs go in (the form panel), profit comes out (the result below). Mobile-first: one column, the form panel on top, then the result. Server-rendered, so there is no loading state. The form is a GET form that disables its empty fields on submit (as on the market page), so the URL carries the view. A link reproduces the view, and the language switch keeps the query.

Query parameters (all optional):

- `item`: the item to craft, by id or by name text.
- `batches` (default 1): number of crafts in the run.
- `craftCity` (default Bridgewatch, the first crafting city): where the item is crafted; its crafting bonus and station follow it.
- `buyCity`, `sellCity` (default `craftCity`): where resources are bought and where the output is sold. The form's selects start on a "Same as crafting city" option with an empty value, left out of the URL.
- `focus=1`: spend focus points on the craft.
- `premium=1`: premium account bonus on.
- `buy=instant|order`, `sell=instant|order` (default `instant`): buy resources from sell orders, or sell the output into buy orders, instantly; `order` uses the other side of the book.
- `fee` (default 0): station usage fee, in silver per craft.
- `craft=<id,id>`: intermediate item ids marked craft instead of buy, sorted; the rest of the tree is bought.

Layout, top to bottom in the result:

1. Summary: resource cost, station fee, revenue, profit per batch, profit per unit, margin %. Profit and loss use sign, colour and icon together (emerald / crimson).
2. Stale banner: shown when any price used is older than the freshness threshold; the stale values are faded with their age.
3. Warnings list: one line per problem (missing price, old price), each with its date.
4. Crafting tree: each node shows name, quantity, unit cost and the date of its price. Intermediates have a buy/craft toggle link that rewrites `craft=`.
5. Shopping list table: resource, quantity, cost per city; the cheapest city is marked with an icon and border, not colour alone.
6. Constants version (`/about` shows the same value).

States:

- No `item`: the form only.
- `item` text that is not a craftable id: a list of candidate items as links (one per match); no match: an empty state with a themed line.
- Success: the result above.
- Stale data: the stale banner, above the warnings.
- Database or constants error: a crimson panel with the translated error code; the form stays shown; the page answers 200.

## Armory (builds)

Page `/<lang>/builds` lists the saved builds of this browser; `/<lang>/builds/new` is the editor, `/<lang>/builds/[slug]` a saved build, `/<lang>/builds/compare` the comparison. Server-rendered from the query string.

Editor layout:

- Slot rack: the 10 slots as rune-framed sockets on a stone rack, in this order: main hand, off hand, head, armor, shoes, cape, bag, mount, food, potion.
- Clicking a slot is a link that opens the slot search, rendered by the server from the URL (`pick`, `pq`, `ptier`, `pench`: the picked slot, the search text, tier and enchantment). A result is a link that fills the slot.
- Quality: a quality select per filled slot.
- Two-handed: while a two-handed main hand is equipped, the off hand is disabled with a note.
- Build sheet, parchment scroll: item power first; then stats grouped by theme (offence, defence, utility, movement, other) with the note "Stats at base quality"; then the cost in the chosen city (`city`), with a partial marker when some items have no price and excluded items flagged by a text label, not colour alone.
- Name field, Save (a form action; a failure shows `build-save-error`), then share and edit links on the saved build.

Compare page: one column per build (2 to 4), the reference column marked with a text label. Per row, each other build shows its absolute and its relative difference against the reference. The best value of a row is marked with an icon and a border, not colour alone.

States:

- Saved list empty: EmptyState.
- Database error: a crimson panel `builds-error`, the page answers with status 200.
- Compare with a wrong number of ids or an unknown slug: a crimson panel `compare-error`.

## Test ids

Every later UI story uses these `data-testid` values.

- Header: `header-logo`, `header-nav-armory`, `header-nav-market`, `header-nav-forge`, `header-server-select`, `header-lang-switch`
- Footer: `footer-aodp-credit`, `footer-disclaimer`, `footer-about-link`
- Home: `home-card-armory`, `home-card-market`, `home-card-forge`, `home-freshness`, `home-recent-items`, `home-recent-item`, `home-recent-empty`
- Market: `market-search-input`, `market-filter-tier`, `market-filter-enchantment`, `market-filter-category`, `market-search-submit`, `market-results`, `market-result-row`, `market-result-count`, `market-empty`, `market-watchlist`, `market-watchlist-row`, `market-track-button`, `market-gold-link`, `market-gold-chart`, `market-period-select`
- Trade routes: `routes-input`, `routes-table`, `routes-row`, `routes-empty`, `routes-error`, `market-routes-link`
- Item sheet: `item-icon`, `item-name`, `item-tier`, `item-enchantment`, `item-category`, `item-recipe`, `item-recipe-resource`, `item-no-recipe`, `market-price-table`, `market-price-row`, `market-price-age`, `market-quality-select`, `market-track-button`, `market-history-chart`, `market-period-select`, `market-scale-select`
- About: `about-sources`, `about-aodp-credit`, `about-disclaimer`, `about-constants-version`
- Coming soon: `builds-coming-soon`, `craft-coming-soon` (retired)
- Armory: `builds-new`, `builds-saved-list`, `builds-saved-item`, `builds-saved-empty`, `build-slot-<slot>`, `build-slot-search`, `build-search-result`, `build-quality-select`, `build-offhand-note`, `build-name-input`, `build-save`, `build-save-error`, `build-share-link`, `build-edit-link`, `build-city-select`, `build-ip`, `build-stat-row`, `build-cost`, `build-cost-partial`, `build-cost-item`, `build-cost-excluded`, `builds-error`
- Compare: `compare-column`, `compare-row`, `compare-diff`, `compare-best`, `compare-error`
- Forge: `craft-item-input`, `craft-batches`, `craft-city-select`, `craft-buy-city-select`, `craft-sell-city-select`, `craft-focus`, `craft-premium`, `craft-result`, `craft-profit`, `craft-margin`, `craft-stale-banner`, `craft-warning`, `craft-tree`, `craft-tree-toggle`, `craft-shopping-list`, `craft-constants-version`, `craft-item-option`, `craft-error`
- Ranking: `ranking-category-select`, `ranking-city-select`, `ranking-sort-select`, `ranking-table`, `ranking-row`, `ranking-empty`
- Errors: `error-page`, `error-status`
- States: `market-error`, `compare-empty`
