#!/usr/bin/env bash
# Acceptance tests for #95: timing tests must not depend on wall-clock time.
# test-db.test.ts: stop() leaves no postmaster (state checks, 30 s hang bound, a no-op pg_ctl on PATH) and the old
# timing test is deleted from scripts/test-db.test.ts. The rewritten us-45 schedule test is run by us-45/run.sh.
# The load criteria (8 busy CPUs, 5 runs) are verified by running this script under load, not asserted here.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh
make deps || echo "make deps failed"
bun test --timeout 90000 ./tests/acceptance/us-95/test-db.test.ts
