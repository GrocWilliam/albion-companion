#!/usr/bin/env bash
# Acceptance tests for #118: "Extend the dump fixture to every build slot and define the build fields".
#
# bun test only: no server, browser, database or network. Criteria (fixture.test.ts):
#  1. fixture parsed: unresolved [], 50..300 items, previous ids kept.
#  2. each of the 10 slots has >= 3 items; main hand has 3 two-handed and 3 others; the listed ids are present.
#  3. an @1 variant exists for main hand, off hand, head, armor, shoes, cape.
#  4. SLOTS / GEAR_SLOTS / THEMES exact; STAT_FIELDS themes valid, one lower-is-better.
#  5. docs/dumps.md `## Build fields` table matches STAT_FIELDS.
#  6. every STAT_FIELDS key is an @<key> attribute on a raw fixture item with a known @slottype.
#  7. docs/dumps.md mentions @slottype and @twohanded.
#  8. "make test passes": covered by us-8's toolchain test (make test on a clean checkout) and CI, not repeated here.
# Also: us-8's parse test bound changed 150 -> 300.
cd "$(dirname "$0")/../../.." || exit 1
make deps || echo "make deps failed"
exec bun test --timeout 60000 ./tests/acceptance/us-118/fixture.test.ts
