#!/usr/bin/env bash
# Acceptance tests for #17: "Package the app in a Dockerfile with an entrypoint and compose file".
#
# CI has no Docker: no image is built or run. The deployment files are read, and docker/entrypoint.sh is started
# directly (START_POSTGRES=0, APP_DIR=<repo>, a test db's DATABASE_URL, PORT=<free port>), standing in for the
# container the forge runs after the merge.
#
#   files.test.ts       Dockerfile (debian:bookworm-slim stage, EXPOSE 8080, postgresql-16, entrypoint),
#                       docker-compose.yml (web + postgres, web START_POSTGRES=0), bash -n docker/entrypoint.sh
#   entrypoint.test.ts  first start on an empty unmigrated db: /health 200 {"status":"ok"} within 60 s, T4_BAG
#                       searchable, 1 import row; restart on the imported db: /health 200 within 60 s, still 1 import
#   toolchain.test.ts   make test on a clean checkout
#
# The app is the built one (`make build` unless FORGE_PREBUILT is set). The test db comes from
# `bun scripts/test-db.ts serve` (tests/acceptance/support/stack.sh); entrypoint.test.ts drops its schema so it is
# empty and unmigrated. No network.
#
# Run from anywhere: bash tests/acceptance/us-17/run.sh

cd "$(dirname "$0")/../../.." || exit 1
source tests/acceptance/support/stack.sh

make deps || echo "make deps failed: the tests needing dependencies will fail"
build_app || echo "make build failed: the entrypoint tests will fail"

# A failed start leaves DATABASE_URL unset; the tests report it.
start_test_db || true

bun test \
  ./tests/acceptance/us-17/files.test.ts \
  ./tests/acceptance/us-17/entrypoint.test.ts \
  ./tests/acceptance/us-17/toolchain.test.ts
