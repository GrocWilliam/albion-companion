# Albion Companion: the web app, PostgreSQL 16 and Bun in one image (docs/architecture.md, Deployment).
# Runtime: docker/entrypoint.sh starts Postgres (unless START_POSTGRES=0), migrates, imports the bundled sample when
# `items` is empty, then serves on $PORT (8080).

# --- build: the SvelteKit app (build/) and the production node_modules
FROM node:22-bookworm AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN make build-web && npm prune --omit=dev --no-audit --no-fund

# --- collector: the Go price collector (static binary)
FROM golang:1.27-bookworm AS collector
WORKDIR /src/collector
COPY collector/go.mod collector/go.sum ./
RUN go mod download
COPY collector ./
RUN CGO_ENABLED=0 go build -o /out/collector ./cmd/collector

# --- bun: only its binary is copied into the runtime stage
FROM oven/bun:1-debian AS bun

# --- runtime
FROM debian:bookworm-slim
ARG DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
  && install -d /usr/share/postgresql-common/pgdg \
  && curl -fsSL -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc \
  && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.asc] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends postgresql-16 \
  && apt-get purge -y --auto-remove curl gnupg \
  && rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun

WORKDIR /app
COPY --from=build /src/package.json ./
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/build ./build
COPY --from=collector /out/collector /app/build/collector
COPY drizzle ./drizzle
COPY importer ./importer
COPY src/lib/server ./src/lib/server
COPY src/lib/servers.ts src/lib/text.ts ./src/lib/
COPY src/lib/calc/buildFields.ts ./src/lib/calc/
COPY tests/fixtures/dumps ./tests/fixtures/dumps
COPY scripts/backup.sh scripts/restore.sh ./scripts/
COPY docker/entrypoint.sh ./docker/entrypoint.sh
RUN chmod +x docker/entrypoint.sh

ENV NODE_ENV=production \
  APP_DIR=/app \
  PORT=8080 \
  START_POSTGRES=1 \
  COLLECTOR_ENABLED=1 \
  PGDATA=/var/lib/postgresql/data
VOLUME /var/lib/postgresql/data
EXPOSE 8080
ENTRYPOINT ["/app/docker/entrypoint.sh"]
