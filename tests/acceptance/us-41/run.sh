#!/usr/bin/env bash
# Acceptance tests for #41: "Add the gold_prices table and its migration".
#
# Criteria:
#  1. Given an empty database, make migrate exits 0 and the public schema has exactly the ten tables plus the journal.
#  2. Given a migrated database, gold_prices has server text not null, ts timestamptz not null, price integer not null;
#     its primary key is (server, ts).
#  3. Given a migrated database, a second insert of ('europe', '2026-11-20T10:00:00Z', 5000) fails with a unique violation.
#  4. Given a migrated database, server 'mars' fails with a check violation; a null price fails with a not-null violation.
#  5. Given a database migrated only to 0000 holding imported items, make migrate exits 0, gold_prices exists and the
#     items count is unchanged; a second make migrate exits 0 and applies nothing.
#  6. Given scripts/test-db.ts startTestDb(), the database already has gold_prices.
#  7. Given the change, bash tests/acceptance/us-4/run.sh exits 0 (with the updated table list).
#  Rule (no criterion number): only the collector writes gold_prices; src/ and importer/ never insert, update or delete it.
#
#   migrate.test.ts          criteria 1, 5, 6
#   gold-prices.test.ts      criteria 2, 3, 4 and the writer rule
#   earlier-stories.test.ts  criterion 7
#
# Databases come from `bun scripts/test-db.ts serve` (PostgreSQL 16 from PATH); the migration CLI is run through
# `make migrate`. No app server or browser; the app is not built by this story.
#
# Run from anywhere: bash tests/acceptance/us-41/run.sh

cd "$(dirname "$0")/../../.." || exit 1

make deps || echo "make deps failed: the tests needing dependencies will fail"

exec bun test \
  ./tests/acceptance/us-41/migrate.test.ts \
  ./tests/acceptance/us-41/gold-prices.test.ts \
  ./tests/acceptance/us-41/earlier-stories.test.ts
