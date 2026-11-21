#!/usr/bin/env bash
# Acceptance tests for #46: "Ship the collector in the Docker image and start it from the entrypoint".
# No Docker in CI: files.test.ts reads the Dockerfile; entrypoint.test.ts starts docker/entrypoint.sh directly
# (START_POSTGRES=0, built app, test db, fake AODP) in place of the container. Then us-17's run.sh must still pass
# (support/deploy.ts startEntrypoint sets COLLECTOR_ENABLED=0 by default). No network.
# Run from anywhere: bash tests/acceptance/us-46/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the entrypoint tests will fail"
start_test_db || true

status=0
bun test --timeout 200000 ./tests/acceptance/us-46/files.test.ts ./tests/acceptance/us-46/entrypoint.test.ts || status=1
# us-17 must keep passing with the updated support layer.
bash tests/acceptance/us-17/run.sh || status=1
exit $status
