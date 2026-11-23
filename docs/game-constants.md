# Game constants

Loaded on every importer run from `importer/game-constants.json` (`{key, value, effective_from, source}`) and
`importer/city-bonuses.json` into `game_constants`, upserted on `(key, effective_from)`. No numeric game constant lives in
code, except the item power formula (see Item power). `source` is a wiki.albiononline.com page URL when the value was checked, `default` when it could not be confirmed
(the value is then the default below).

| Key | Meaning | Unit | Craft formula | Source |
| --- | --- | --- | --- | --- |
| `market_tax_premium` | Sales tax with premium | fraction | `tax` when selling | default |
| `market_tax_standard` | Sales tax without premium | fraction | `tax` when selling | default |
| `order_setup_fee` | Fee when placing a buy or sell order | fraction | buy by order and sell by order | default |
| `rrr_base` | Resource return rate, no bonus, no focus | fraction | return rate | default |
| `rrr_city_bonus` | Return rate in a city with the item's bonus | fraction | return rate | default |
| `rrr_focus` | Return rate with focus | fraction | return rate | default |
| `rrr_focus_city_bonus` | Return rate with focus and city bonus | fraction | return rate | default |
| `station_fee_factor` | Station fee per item value point | factor | station fee | default |
| `station_usage_fee_default` | Default station usage fee | silver per 100 nutrition | station fee | default |
| `low_volume_threshold` | Daily volume under which an item is low volume | items per day | warning only | default |

## Formulas

- Buy instantly at `sellPriceMin`.
- Buy by order at `buyPriceMax × (1 + order_setup_fee)`.
- Sell instantly for `buyPriceMax × (1 − tax)`.
- Sell by order for `sellPriceMin × (1 − tax − order_setup_fee)`.
- The return rate is chosen by focus and city bonus: `rrr_base`, `rrr_city_bonus`, `rrr_focus` or `rrr_focus_city_bonus`.
- Station fee = item value × `station_fee_factor` × usage fee / 100 × output count.
- Margin = profit / (resource cost + station fee) × 100.

## City bonuses

`importer/city-bonuses.json` maps each of the 7 crafting cities to the `items.category` / `items.subcategory` names it
gives the bonus for. Each pair is loaded as key `city_bonus:<locationId>:<category>`, value `1`, with the
`effective_from` and `source` of the `rrr_city_bonus` entry.

## Item value

The item value is `items.stats.itemvalue` when present, else Σ count × item value of the resources of the variant-0
recipe, recursively. When it is unknown the station fee is 0 and the result carries `station_fee_unknown`.

## Item power

The only numeric formula in `src/lib/calc/itemPower.ts` (the one exception to "no constant in code"): item power = 300 + 100 × tier + 100 × enchantment + quality bonus, with tier 1 to 8 and enchantment 0 to 4. Mastery and spec bonuses are not included.

| Quality | Name | Quality bonus |
| --- | --- | --- |
| 1 | normal | 0 |
| 2 | good | 20 |
| 3 | outstanding | 40 |
| 4 | excellent | 60 |
| 5 | masterpiece | 100 |

Source: https://wiki.albiononline.com/wiki/Item_Power. Not checked: the wiki answers the build's HTTP requests with a Cloudflare challenge (HTTP 403), so the figures above come from the project's own notes and were not compared with the page. Check the page before relying on them.

## Sources

The wiki (wiki.albiononline.com) could not be reached when this table was filled, so no value was confirmed: every
`source` is `default` and the city bonuses inherit it. Replace `default` with the page URL once a value is checked.
