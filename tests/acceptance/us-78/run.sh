#!/usr/bin/env bash
# Acceptance tests for #78: "The staging image builds: make build in the Dockerfile must not need Go".
#
# CI has no Docker: no image is built. The Dockerfile's `build` stage commands that run make are executed in a copy
# of the repo whose PATH holds a `go` that fails (what the node:22 stage has), and the final stage must still
# copy the collector to /app/build/collector. A real `make build` with Go checks build/collector as before.
#
# Run from anywhere: bash tests/acceptance/us-78/run.sh
cd "$(dirname "$0")/../../.." || exit 1
make deps || echo "make deps failed"
bun test ./tests/acceptance/us-78/build.test.ts
