#!/usr/bin/env bash
# Acceptance tests for #2: "Record the architecture additions and UI test ids in the docs".
#
# This story is documentation only, so the checks read the documented text and
# need no server, browser or build. Each check is named after the criterion it
# covers. Expected text is copied from the story; matching is literal (grep -F)
# and whitespace-tolerant where the story does not fix the column spacing.
#
# Criteria:
#  1. docs/architecture.md: DB client row, and the npm/Bun sentence.
#  2. docs/architecture.md: the 7 layout lines with their descriptions.
#  3. docs/architecture.md: the 3 dependency rules, the items row
#     (search_names), and the foreign key sentence.
#  4. docs/architecture.md: flat-key bullet, cookies bullet, START_POSTGRES row,
#     the Go-steps text and the test-db text.
#  5. docs/architecture.md: unchanged parts still present (two headings, AODP_MAX_RPM row).
#  6. docs/ui.md: fonts, flat-key rule, a Test ids section listing every id,
#     and no static/fonts/ left.
#  7. CLAUDE.md: markdown links to docs/architecture.md, docs/prd.md and docs/ui.md.
#
# Run from anywhere: bash tests/acceptance/us-2/run.sh

cd "$(dirname "$0")/../../.." || exit 1

ARCH=docs/architecture.md
UI=docs/ui.md
CLAUDE=CLAUDE.md

fails=0

check() { # name, command...
  local name=$1
  shift
  if "$@" >/dev/null 2>&1; then
    echo "ok    - $name"
  else
    echo "FAIL  - $name"
    fails=$((fails + 1))
  fi
}

contains() { # file, text
  grep -qF -- "$2" "$1"
}

same_line() { # file, text, text (both on one line)
  grep -F -- "$2" "$1" | grep -qF -- "$3"
}

absent() { # file, text
  ! grep -qF -- "$2" "$1"
}

# Text of the "## Test ids" section of ui.md (empty if the section is missing).
test_ids_section() {
  awk '/^## Test ids/{f=1; next} /^## /{f=0} f' "$UI"
}

# ---- Criterion 1: DB client row and npm/Bun sentence ----------------------
check "1: architecture.md has the DB client row" \
  grep -qFx -- '| DB client | postgres.js via drizzle-orm/postgres-js | Same client under Node (vite dev) and Bun |' "$ARCH"
check "1: architecture.md has the npm/Bun sentence" \
  contains "$ARCH" 'Dependencies are installed with npm (`package-lock.json`); scripts run with Bun.'

# ---- Criterion 2: the 7 layout lines --------------------------------------
check "2: layout line src/params/lang.ts (route matcher en|fr)" \
  same_line "$ARCH" 'src/params/lang.ts' 'route matcher en|fr'
check "2: layout line src/lib/server/config.ts (env vars parsed by Zod)" \
  same_line "$ARCH" 'src/lib/server/config.ts' 'env vars parsed by Zod (never $env/* in lib/server, so Bun can import it)'
check "2: layout line src/lib/text.ts (normalizeSearch)" \
  same_line "$ARCH" 'src/lib/text.ts' 'normalizeSearch (shared by importer and search)'
check "2: layout line tests/support/ (app and browser helpers for e2e)" \
  same_line "$ARCH" 'tests/support/' 'app and browser helpers for e2e'
check "2: layout line tests/e2e/ (Playwright e2e)" \
  same_line "$ARCH" 'tests/e2e/' 'Playwright e2e (playwright-core from $PLAYWRIGHT_DIR)'
check "2: layout line tests/acceptance/support/ (shared acceptance helpers)" \
  same_line "$ARCH" 'tests/acceptance/support/' 'shared acceptance helpers (not frozen; may re-export tests/support)'
check "2: layout line docs/dumps.md (dump fields the importer reads)" \
  same_line "$ARCH" 'docs/dumps.md' 'dump fields the importer reads'

# ---- Criterion 3: dependency rules, items row, foreign key sentence -------
check "3: rule: lib/server/<module> takes the db client as first parameter" \
  contains "$ARCH" '`lib/server/<module>` functions take the db client as their first parameter; only routes and CLIs import `lib/server/db/index.ts`.'
check "3: rule: lib/ui, lib/text.ts and lib/calc never import lib/server" \
  contains "$ARCH" '`lib/ui`, `lib/text.ts` and `lib/calc` never import `lib/server`.'
check "3: rule: pages load data by calling lib/server/<module>, not /api" \
  contains "$ARCH" 'Pages load data by calling `lib/server/<module>`, not by fetching `/api`, except where a spec says so.'
check "3: items row mentions search_names (normalized, fr falling back to en)" \
  same_line "$ARCH" '| items |' 'search_names (jsonb `{en, fr}`, normalized lowercase without accents, fr falling back to en)'
check "3: sentence: price/watchlist/recipe item_id and location_id are foreign keys" \
  contains "$ARCH" 'Every price/watchlist/recipe `item_id` and `location_id` is a foreign key.'

# ---- Criterion 4: flat keys, cookies, START_POSTGRES, Go steps, test-db ---
check "4: interfaces bullet on flat keys by prefix" \
  contains "$ARCH" 'UI messages are flat keys namespaced by prefix: `common_`, `market_`, `craft_`, `builds_`, `glossary_`.'
check "4: interfaces bullet on cookies lang and server" \
  contains "$ARCH" 'Cookies: `lang` (explicit choice, wins over `Accept-Language` on `/`), `server`.'
check "4: configuration row START_POSTGRES" \
  contains "$ARCH" '| START_POSTGRES | 1 | Entrypoint starts the bundled Postgres; 0 when DATABASE_URL points elsewhere (compose) |'
check "4: testing text on Go steps running only when collector/go.mod exists" \
  contains "$ARCH" 'Go steps (`go vet`, `gofmt -l`, `go test ./...`) run only when `collector/go.mod` exists.'
check "4: testing text on test databases from scripts/test-db.ts" \
  contains "$ARCH" 'Test databases come from `scripts/test-db.ts`'

# ---- Criterion 5: unchanged parts still there ------------------------------
check "5: heading ## Module map (build order) is kept" \
  grep -qFx -- '## Module map (build order)' "$ARCH"
check "5: heading ## Deployment is kept" \
  grep -qFx -- '## Deployment' "$ARCH"
check "5: AODP_MAX_RPM configuration row is kept" \
  contains "$ARCH" '| `AODP_MAX_RPM` | `120` | Collector cap |'

# ---- Criterion 6: ui.md -----------------------------------------------------
check "6: ui.md names @fontsource/cinzel" \
  contains "$UI" '@fontsource/cinzel'
check "6: ui.md names @fontsource-variable/inter" \
  contains "$UI" '@fontsource-variable/inter'
check "6: ui.md flat-key rule with common_nav_armory" \
  same_line "$UI" 'with a flat key namespaced by prefix' '`common_nav_armory`'
check "6: ui.md has a ## Test ids section" \
  grep -qFx -- '## Test ids' "$UI"
check "6: ui.md no longer contains static/fonts/" \
  absent "$UI" 'static/fonts/'

# Every id from the story must be listed in the Test ids section (not merely
# mentioned elsewhere). The boundary class stops "home-recent-item" matching
# inside "home-recent-items".
TEST_IDS=(
  header-logo header-nav-armory header-nav-market header-nav-forge header-server-select header-lang-switch
  footer-aodp-credit footer-disclaimer footer-about-link
  home-card-armory home-card-market home-card-forge home-freshness home-recent-items home-recent-item home-recent-empty
  market-search-input market-filter-tier market-filter-enchantment market-filter-category market-search-submit
  market-results market-result-row market-result-count market-empty
  item-icon item-name item-tier item-enchantment item-category item-recipe item-recipe-resource item-no-recipe
  about-sources about-aodp-credit about-disclaimer about-constants-version
  builds-coming-soon craft-coming-soon
  error-page error-status
)
section=$(test_ids_section)
for id in "${TEST_IDS[@]}"; do
  check "6: Test ids section lists $id" \
    bash -c 'printf "%s\n" "$0" | grep -qE "(^|[^A-Za-z0-9_-])$1([^A-Za-z0-9_-]|\$)"' "$section" "$id"
done

# ---- Criterion 7: CLAUDE.md links the three docs ----------------------------
check "7: CLAUDE.md links docs/architecture.md" \
  contains "$CLAUDE" '](docs/architecture.md)'
check "7: CLAUDE.md links docs/prd.md" \
  contains "$CLAUDE" '](docs/prd.md)'
check "7: CLAUDE.md links docs/ui.md" \
  contains "$CLAUDE" '](docs/ui.md)'

echo
if [ "$fails" -ne 0 ]; then
  echo "$fails check(s) failed"
  exit 1
fi
echo "all checks passed"
