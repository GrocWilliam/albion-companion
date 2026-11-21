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

Every text/background pair used must pass WCAG AA (4.5:1 normal text, 3:1 large text); a unit test checks the pairs listed in `src/lib/ui/contrast-pairs.ts`.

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
| `/market/[itemId]` | Item sheet (icon, names, tier, recipe); later prices and history | foundation, market |
| `/craft`, `/craft/ranking` | Craft calculator, ranking | crafting |
| `/builds`, `/builds/[slug]`, `/builds/compare` | Build list, editor, comparison | builds |

## Shared components (`src/lib/ui`, Tailwind utilities only)

Button (primary gold, secondary iron, ghost), Card (iron, parchment "scroll" variant), Badge (tier, quality, stale, fresh), ItemSlot (rune-framed socket with icon), Table (sortable, sticky header, keyboard focusable headers), Divider (ornamental SVG), EmptyState, Freshness ("12 min ago", stale variant faded "fog" with icon), Price (silver with locale separators). LineChart (our own SVG, never a chart library; pure helpers in `chart.ts`: one path per visible series, time and value axis ticks, optional volume bars under the lines on the same time axis, a legend whose buttons toggle series in local state, and an `sr-only` table listing every point; all labels and formatters are props). Custom CSS limited to `@font-face`.

## Screen states

Every data screen has: loading (skeleton), empty (EmptyState with a themed line), error (crimson panel with the translated error code), success. Stale data: faded with an icon and its age.

## Rules

- Quality tiers use distinct border styles, not colour alone. Profit/loss use sign, colour and icon together.
- Ornaments are original or open-licensed SVG; the only game-derived images are item icons from the render service. No game logos or artwork.
- Motion: hover glow and panel reveal only, disabled under `prefers-reduced-motion`.
- Keyboard: all controls reachable; visible ember focus ring; touch targets ≥ 44 px.
- No hard-coded UI string: every text is a Paraglide message with a flat key namespaced by prefix: `common_`, `market_`, `craft_`, `builds_`, game terms `glossary_` (e.g. `common_nav_armory`, `glossary_category_<id>`).
- `data-testid` naming: kebab-case `<page>-<element>` (e.g. `market-search-input`, `header-lang-switch`).

## Test ids

Every later UI story uses these `data-testid` values.

- Header: `header-logo`, `header-nav-armory`, `header-nav-market`, `header-nav-forge`, `header-server-select`, `header-lang-switch`
- Footer: `footer-aodp-credit`, `footer-disclaimer`, `footer-about-link`
- Home: `home-card-armory`, `home-card-market`, `home-card-forge`, `home-freshness`, `home-recent-items`, `home-recent-item`, `home-recent-empty`
- Market: `market-search-input`, `market-filter-tier`, `market-filter-enchantment`, `market-filter-category`, `market-search-submit`, `market-results`, `market-result-row`, `market-result-count`, `market-empty`, `market-watchlist`, `market-watchlist-row`, `market-track-button`, `market-gold-link`, `market-gold-chart`, `market-period-select`
- Item sheet: `item-icon`, `item-name`, `item-tier`, `item-enchantment`, `item-category`, `item-recipe`, `item-recipe-resource`, `item-no-recipe`, `market-price-table`, `market-price-row`, `market-price-age`, `market-quality-select`, `market-track-button`, `market-history-chart`, `market-period-select`, `market-scale-select`
- About: `about-sources`, `about-aodp-credit`, `about-disclaimer`, `about-constants-version`
- Coming soon: `builds-coming-soon`, `craft-coming-soon`
- Errors: `error-page`, `error-status`
