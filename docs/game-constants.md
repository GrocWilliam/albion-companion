# Game constants

Loaded on every importer run from `importer/game-constants.json` (`{key, value, effective_from, source}`) and
`importer/city-bonuses.json` into `game_constants`, upserted on `(key, effective_from)`. No numeric game constant lives in
code. `source` is a wiki.albiononline.com page URL when the value was checked, `default` when it could not be confirmed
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

## Sources

The wiki (wiki.albiononline.com) could not be reached when this table was filled, so no value was confirmed: every
`source` is `default` and the city bonuses inherit it. Replace `default` with the page URL once a value is checked.
