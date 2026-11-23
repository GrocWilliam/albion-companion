# Dump fields

The importer reads two files of [ao-bin-dumps](https://github.com/ao-data/ao-bin-dumps) (`DUMPS_DIR`, default
`tests/fixtures/dumps`):

- `items.json`: the game's `items.xml` converted to JSON. Attributes are keys starting with `@`, values are always
  strings. A child element that occurs once is an object, several times an array: the parser accepts both everywhere.
- `formatted/items.json`: an array with one entry per item id, holding its localized names.

`importer/parse.ts` (`parseDumps`) turns them into `items` and `recipes` rows. Examples below are taken from the real
dumps (checked 2026-11-20) and are in the fixture `tests/fixtures/dumps/`, a trimmed sample in the same format (rebuild
it with `bun scripts/build-dump-fixture.ts <items.json> <formatted/items.json>` from a local checkout).

## `items.json`

Items sit under `items.<kind>`, where `<kind>` is the element name: `equipmentitem` (bags, armor), `weapon`,
`simpleitem` (resources), `consumableitem`, `mount`, … Every child of `items` is read as an item kind except the `@`
attributes and `shopcategories` (the market category tree). The kind itself is not stored.

| Field | Meaning | Example | Parsed into |
| --- | --- | --- | --- |
| `@uniquename` | Item name, the item id of a non-enchanted item | `"T5_MAIN_SWORD"` | `itemId` |
| `@tier` | Tier 1–8 | `"5"` | `tier` (number). Missing on 166 items (mount skins…): taken from the `T<n>_` prefix, else `null` |
| `@enchantmentlevel` | On standalone entries (resources): their enchantment, `0` when plain | `"2"` on `T5_METALBAR_LEVEL2` | `enchantment` and the `@<n>` id suffix (see below) |
| `@shopcategory` | Market category | `"weapons"`, `"bags"`, `"armors"`, `"crafting"` | `category` |
| `@shopsubcategory1` | Market subcategory | `"sword"`, `"bags"`, `"leather_armor"`, `"refinedresources"`, `"resources"` | `subcategory` |
| `@craftingcategory` | Crafting category of the item | `"sword"`, `"bag"`, `"hide"` | recipe `station` (and kept in `stats`) |
| `@itemvalue` | Item value, used for the station fee | `"1536"` | `stats.itemvalue` (see [game-constants.md](game-constants.md)) |
| other `@` attributes | Raw stats | `"@itempower": "800"`, `"@weight": "7.6"`, `"@shopsubcategory2": "sword_sword"` | `stats`, key without `@`, value as the raw string (`{"itempower": "800"}`); the typed keys `slot` (`@slottype` when one of `SLOTS`), `twoHanded` (boolean) and `values` (`STAT_FIELDS` as numbers) are added next to them, see Build fields |

Nested elements other than `craftingrequirements` and `enchantments` (`craftingspelllist`, `SocketPreset`,
`AudioInfo`, …) are ignored.

### `craftingrequirements` and `craftresource`

`craftingrequirements` is one object, or an array of objects when the item has several recipes. Each one becomes a
recipe row whose `variant` is its index (0..n); `T5_LEATHER` has variant 0 (2 hides + 1 lower leather) and variant 1
(1 hide + 1 `T1_FACTION_STEPPE_TOKEN_1` + 1 lower leather).

| Field | Meaning | Example | Parsed into |
| --- | --- | --- | --- |
| `craftingrequirements.@time` | Craft time | `"1.5"` | `craftTime` (number, `0` when missing) |
| `craftingrequirements.@amountcrafted` | Items produced per craft (refining) | `"1"` | `outputCount` (`1` when missing) |
| `craftingrequirements.@silver`, `@craftingfocus` | Silver cost, focus cost | `"0"`, `"2251"` | not read |
| `craftingrequirements.craftresource` | Ingredients: one object or an array | see below | `resources` |
| `craftresource.@uniquename` | Ingredient name | `"T5_METALBAR"` | `item_id` (with `@<n>`, see below) |
| `craftresource.@count` | Ingredient count, a positive integer | `"16"` | `count` (number) |
| `craftresource.@enchantmentlevel` | Ingredient enchantment, absent or `"0"` when plain | `"2"` | the `@<n>` suffix of `item_id` |

`T5_MAIN_SWORD`'s base recipe:

```json
"craftingrequirements": {
  "@silver": "0", "@time": "1.5", "@craftingfocus": "2251",
  "craftresource": [
    { "@uniquename": "T5_METALBAR", "@count": "16" },
    { "@uniquename": "T5_LEATHER", "@count": "8" }
  ]
}
```

gives `{ itemId: "T5_MAIN_SWORD", variant: 0, resources: [{ item_id: "T5_METALBAR", count: 16 }, { item_id:
"T5_LEATHER", count: 8 }], outputCount: 1, craftTime: 1.5, station: "sword" }`.

Requirements without any `craftresource` (paid in a currency only, such as faction tokens) give no recipe. A recipe with
a resource matching no parsed item is left out and its resource id is listed in `unresolved`.

### `enchantments` (enchanted equipment)

Enchanted equipment is not a separate entry: the base item holds `enchantments.enchantment` (one object or an array),
one element per level with its own `@enchantmentlevel`, overridden stats and `craftingrequirements`:

```json
"enchantments": { "enchantment": [ {
  "@enchantmentlevel": "2", "@itempower": "1000", "@durability": "45563",
  "craftingrequirements": { "@time": "2.5", "craftresource": [
    { "@uniquename": "T5_METALBAR_LEVEL2", "@enchantmentlevel": "2", "@count": "16" },
    { "@uniquename": "T5_LEATHER_LEVEL2", "@enchantmentlevel": "2", "@count": "8" } ] },
  "upgraderequirements": { "upgraderesource": { "@uniquename": "T5_SOUL", "@count": "288" } }
} ] }
```

Each level becomes its own item row `<base>@<n>` (`T5_MAIN_SWORD@2`, enchantment 2) inheriting the base `tier`,
`category`, `subcategory` and `station`; its `stats` are the base stats overridden by the level's attributes
(`itempower` `"1000"`), and its recipes come from the level's own `craftingrequirements`. `upgraderequirements` are
not read.

### Enchanted resources and their item ids

Enchanted resources are separate entries named `<base>_LEVEL<n>` with `@enchantmentlevel` n: `T5_METALBAR_LEVEL2` has
`"@enchantmentlevel": "2"`. Their item id, the one AODP and `formatted/items.json` use, is the name plus `@<n>`.
A `craftresource` references them by name and level, `{ "@uniquename": "T5_METALBAR_LEVEL2", "@enchantmentlevel":
"2", "@count": "16" }`, which maps to the same id.

| Dump name | `@enchantmentlevel` | Item id |
| --- | --- | --- |
| `T5_METALBAR` | `"0"` or absent | `T5_METALBAR` |
| `T5_METALBAR_LEVEL1` | `"1"` | `T5_METALBAR_LEVEL1@1` |
| `T5_METALBAR_LEVEL2` | `"2"` | `T5_METALBAR_LEVEL2@2` |
| `T4_LEATHER_LEVEL3` | `"3"` | `T4_LEATHER_LEVEL3@3` |

The rule is `itemIdOf(name, n)`: `name` when n is 0, else `name@n`, for item entries, `enchantments` levels and
`craftresource` references alike. Verified on the full dump: all 312 standalone entries with `@enchantmentlevel` > 0
and all 5922 `enchantments` levels exist in `formatted/items.json` under `<name>@<n>`, and parsing the full dump
leaves no resource unresolved.

## `formatted/items.json`

```json
{
  "LocalizationNameVariable": "@ITEMS_T4_BAG",
  "LocalizedNames": { "EN-US": "Adept's Bag", "FR-FR": "Sac de l'adepte", "DE-DE": "Tasche des Adepten", ... },
  "LocalizedDescriptions": { ... },
  "Index": "...",
  "UniqueName": "T4_BAG"
}
```

| Field | Meaning | Example | Parsed into |
| --- | --- | --- | --- |
| `UniqueName` | Item id, with `@<n>` for enchanted ones | `"T4_BAG"`, `"T5_MAIN_SWORD@2"`, `"T5_METALBAR_LEVEL2@2"` | lookup key |
| `LocalizedNames.EN-US` | English name | `"Expert's Broadsword"` | `names.en` |
| `LocalizedNames.FR-FR` | French name | `"Épée large de l'expert"` | `names.fr` (`null` when missing) |

The name of an item row is looked up by its item id, then by its base name. `LocalizedNames` is `null` on 848
entries and 15 have no `FR-FR`; an item with no English name gets its `UniqueName` as `names.en`. Search names are
`normalizeSearch` (`src/lib/text.ts`: NFD, accents removed, lowercase) of the names: `searchNames.en =
normalizeSearch(en)`, `searchNames.fr = normalizeSearch(fr ?? en)` (`"epee large de l'expert"`). Other languages and
`LocalizedDescriptions` are not read.

## Build fields

A build has 10 slots. The dump names an item's slot in `@slottype`, one of `mainhand`, `offhand`, `head`, `armor`,
`shoes`, `cape`, `bag`, `mount`, `food`, `potion` (consumables and mounts carry it too; it ends up in `stats.slottype`, and `stats.slot` when it is one of the 10).
A main-hand item is two-handed when `@twohanded` is `"true"` (`T4_2H_CLAYMORE`), one-handed when `"false"`
(`T4_MAIN_SWORD`); `stats.twoHanded` is that test as a boolean on every item. `stats.values` holds the `STAT_FIELDS` keys present on the item as numbers (non-finite values dropped; `{}` when none; an enchanted row overrides the base values with its level's). The numeric attributes worth summing over a build are listed in `STAT_FIELDS`
(`src/lib/calc/buildFields.ts`, with the `SLOTS`, `GEAR_SLOTS` and `THEMES` lists):

| Field | Meaning | Theme | Lower is better |
| --- | --- | --- | --- |
| `@hitpointsmax` | Maximum health | defence | no |
| `@hitpointsregenerationbonus` | Health regeneration bonus | defence | no |
| `@energymax` | Maximum energy | utility | no |
| `@energyregenerationbonus` | Energy regeneration bonus | utility | no |
| `@crowdcontrolresistance` | Crowd control resistance | defence | no |
| `@physicalarmor` | Physical armor | defence | no |
| `@magicresistance` | Magic resistance | defence | no |
| `@bonusdefensevsplayers` | Damage reduction against players | defence | no |
| `@bonusdefensevsmobs` | Damage reduction against mobs | defence | no |
| `@physicalattackdamagebonus` | Bonus to physical auto-attack damage | offence | no |
| `@magicattackdamagebonus` | Bonus to magic auto-attack damage | offence | no |
| `@physicalspelldamagebonus` | Bonus to physical spell damage | offence | no |
| `@magicspelldamagebonus` | Bonus to magic spell damage | offence | no |
| `@healbonus` | Bonus to healing done | offence | no |
| `@bonusccdurationvsplayers` | Crowd control duration bonus against players | utility | no |
| `@bonusccdurationvsmobs` | Crowd control duration bonus against mobs | utility | no |
| `@magiccooldownreduction` | Spell cooldown reduction | utility | no |
| `@magiccasttimereduction` | Spell cast time reduction | utility | no |
| `@energycostreduction` | Spell energy cost reduction | utility | no |
| `@threatbonus` | Threat generated against mobs | utility | no |
| `@attackspeedbonus` | Auto-attack speed bonus | offence | no |
| `@attackdamage` | Weapon auto-attack damage | offence | no |
| `@movespeedbonus` | Movement speed bonus | movement | no |
| `@mountedmovespeed` | Movement speed multiplier while mounted | movement | no |
| `@mountedhitpointsmax` | Mount health | defence | no |
| `@itempower` | Item power | other | no |
| `@weight` | Item weight | other | yes |

The fixture entries added for these slots were written by hand in the real dump format (no ao-bin-dumps checkout
was available): field names follow the real entries, but values (stats, weights, recipe counts, mount, food and
potion ids and names) are approximate. Replace them by a rebuild from a real checkout when one is at hand.
