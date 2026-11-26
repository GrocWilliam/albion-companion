#!/usr/bin/env bash
# Acceptance tests for #159: "Schedule the daily backup in the container entrypoint".
#
# CI has no Docker: docker/entrypoint.sh is started directly (START_POSTGRES=0, APP_DIR=<repo>, a test db, a free
# port), standing in for the container. A fake `sleep` first in PATH makes the first wait return at once.
#
#   files.test.ts       bash -n, Dockerfile COPY of the backup scripts, docker-compose.yml, deploy.ts default
#   entrypoint.test.ts  no schedule by default, announcement + seconds to 04:00 UTC, backup written, backup failed
# The us-17 and us-46 entrypoint tests are run too: the default env must keep them passing.
cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the entrypoint tests will fail"
start_test_db || true

bun test \
  ./tests/acceptance/us-159/files.test.ts \
  ./tests/acceptance/us-159/entrypoint.test.ts \
  ./tests/acceptance/us-17/files.test.ts \
  ./tests/acceptance/us-17/entrypoint.test.ts \
  ./tests/acceptance/us-46/entrypoint.test.ts
