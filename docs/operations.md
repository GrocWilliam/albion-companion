# Operations: production runbook

How to run Albion Companion in production. The design is in [docs/architecture.md](architecture.md) (Deployment); this
file is the list of commands. Every path below is relative to the repository root unless it says otherwise.

## Running with docker-compose

`docker-compose.yml` runs two services:

- `web`: the app image built from the `Dockerfile` (`bun build/index.js` on port 8080, with the collector and the backup
  loop started by `docker/entrypoint.sh`). It sets `START_POSTGRES: '0'` and points `DATABASE_URL` at the `postgres`
  service. Port `8080:8080` is published, and the `backups` volume is mounted at `/var/lib/postgresql/backups`.
- `postgres`: PostgreSQL 16, with its data in the `pgdata` volume.

Start or update the stack from the repository root:

```sh
docker compose up -d --build
docker compose ps
```

`--build` rebuilds the image from the checkout, so run it after every `git pull`. The app then answers on
`http://<host>:8080` (see [Logs and health](#logs-and-health)).

The bundled-Postgres mode is the single-container alternative: run the image without `START_POSTGRES=0`
(the default is `START_POSTGRES=1`). The entrypoint then initialises `/var/lib/postgresql/data` on first start and starts
PostgreSQL 16 inside the container. Use it only when you do not need a separate database service; the compose file
above is the production layout.

## Environment variables

Set them in `docker-compose.yml` (`environment:`) or on the container. Names and defaults come from the configuration
table of [docs/architecture.md](architecture.md). Values are parsed by Zod at start-up; a bad value stops the process.

| Variable | Default | Production |
| --- | --- | --- |
| `DATABASE_URL` | `postgres://albion:albion@localhost:5432/albion` | Compose sets it to the `postgres` service. With `START_POSTGRES=1` the entrypoint defaults it to the bundled server. |
| `PORT` | `8080` | Port the web app listens on inside the container; compose publishes `8080:8080`. |
| `DEFAULT_SERVER` | `europe` | Server shown to visitors without a `server` cookie: `europe`, `west` or `east`. |
| `STALE_AFTER_HOURS` | `6` | Age after which prices and the last import are shown as stale (`/api/health` `staleAfterHours`). |
| `PRICE_CACHE_SECONDS` | `120` | TTL of the web price cache. Keep the default; `0` disables the cache and is for tests. |
| `DUMPS_DIR` | `tests/fixtures/dumps` | Importer input. Set it to the mounted ao-bin-dumps checkout (see [First import](#first-import)). |
| `AODP_SERVERS` | `europe` | Collector: comma list of `europe`, `west`, `east`. Each listed server is polled every pass. |
| `AODP_BASE_URL_EUROPE`, `AODP_BASE_URL_WEST`, `AODP_BASE_URL_EAST` | `https://europe.albion-online-data.com`, `https://west.albion-online-data.com`, `https://east.albion-online-data.com` | Collector: the public AODP endpoints, one per server. Leave the defaults; the tests point them at a fake. |
| `AODP_MAX_RPM` | `120` | Collector cap on requests per minute, shared by all servers. See [AODP quotas](#aodp-quotas). |
| `AODP_MAX_PER_5MIN` | `250` | Collector cap on requests per rolling 300 s, shared by all servers. See [AODP quotas](#aodp-quotas). |
| `COLLECTOR_PASS_SECONDS` | `300` | Time between collector pass starts. |
| `COLLECTOR_ONCE` | unset | Test only. `1` runs one pass and exits. Leave unset in production. |
| `COLLECTOR_PASSES` | `0` | Test only. Runs n passes then exits; `0` runs forever. Leave `0` in production. |
| `COLLECTOR_CLOCK_SCALE` | `1` | Test only. Speeds up limiter windows, backoff and pass interval. Leave `1` in production. |
| `COLLECTOR_ENABLED` | `1` | Entrypoint: `1` starts `build/collector` in the background; `0` runs the web app alone. |
| `START_POSTGRES` | `1` | Entrypoint: `1` starts the bundled PostgreSQL; `0` uses `DATABASE_URL` (compose sets `0`). |
| `BACKUP_ENABLED` | `1` | Entrypoint: `1` runs `scripts/backup.sh` every day at 04:00 UTC. See [Backup and restore](#backup-and-restore). |
| `BACKUP_DIR` | `/var/lib/postgresql/backups` | Where the dumps `albion-YYYY-MM-DD.dump` are written. Compose mounts the `backups` volume there. |

The entrypoint also reads `APP_DIR` (`/app`), `PGDATA` (`/var/lib/postgresql/data`) and `PG_USER`/`PG_DB`
(`postgres`/`albion`), which the image sets or defaults; leave them alone.

## First import

The web app shows nothing useful until the `items` table holds the game data. The data comes from a checkout of
[ao-bin-dumps](https://github.com/ao-data/ao-bin-dumps) (see [docs/dumps.md](dumps.md) for the files read).

1. Clone the dumps on the host, outside the repository:

   ```sh
   git clone https://github.com/ao-data/ao-bin-dumps /srv/ao-bin-dumps
   ```

2. Mount the checkout read-only into the `web` service and point `DUMPS_DIR` at the mount. In `docker-compose.yml`:

   ```yaml
   web:
     environment:
       DUMPS_DIR: /dumps
     volumes:
       - backups:/var/lib/postgresql/backups
       - /srv/ao-bin-dumps:/dumps:ro
   ```

3. Start the stack with `docker compose up -d`. On start the entrypoint runs `bun importer/index.ts --if-empty`: it
   imports `DUMPS_DIR` only when `items` is empty and skips otherwise. A bad `DUMPS_DIR` makes the importer print one
   line on stderr and exit 1; the entrypoint then stops, so `docker compose logs web` shows the reason.

To load a newer dump into a database that already has items, run the importer by hand. It is idempotent: it upserts
items, replaces recipes and reloads the game constants.

```sh
docker compose exec web bun importer/index.ts
```

## Updating game constants after a patch

Game constants (market tax, crafting constants, city bonuses) live in two files that the importer loads on every run:

- `importer/game-constants.json`: one row per key, `{key, value, effective_from, source}`. For a changed value, add a
  new row with the same `key` and a new `effective_from` (`YYYY-MM-DD`); older rows stay, so past craft results keep
  their numbers.
- `importer/city-bonuses.json`: the crafting cities' bonus categories.

Then:

1. Document the change and its source in `docs/game-constants.md`.
2. Rebuild and restart so the image carries the new files:

   ```sh
   docker compose up -d --build
   ```

   The entrypoint's `--if-empty` run loads the constants even when it skips the item import. To load them without a
   restart, run `docker compose exec web bun importer/index.ts`.

Craft results show the constants version (the latest `effective_from`) on the Forge page, so a user can see which
patch the numbers come from.

## Backup and restore

The entrypoint runs `scripts/backup.sh` every day at 04:00 UTC when `BACKUP_ENABLED=1` (the default). A backup is
`pg_dump -Fc` of `DATABASE_URL` into `BACKUP_DIR` as `albion-YYYY-MM-DD.dump` (UTC date). Only the 7 newest dumps are
kept; other files in the directory are left alone. A failed backup is logged as `backup failed (<code>)` and the web
app keeps running.

The backups live in the `backups` volume, mounted at `BACKUP_DIR`. Copy them off the host regularly: a volume is not a
backup on its own.

Manual backup, now:

```sh
docker compose exec web scripts/backup.sh
```

It prints the path of the file it wrote.

Restore a dump made by `scripts/backup.sh`:

1. Stop the web service. The collector runs inside the `web` container, so stopping it also stops the collector; a
   collector write during a restore would race with it.

   ```sh
   docker compose stop web
   ```

2. Run `scripts/restore.sh` once in a throwaway `web` container, with the dump path as seen inside the container:

   ```sh
   docker compose run --rm --no-deps --entrypoint bash web \
     scripts/restore.sh /var/lib/postgresql/backups/albion-YYYY-MM-DD.dump
   ```

   `restore.sh` runs `pg_restore --clean --if-exists --single-transaction` into `DATABASE_URL`: existing objects are
   replaced, and a failed restore leaves the database as it was.

3. Start the app again, which also restarts the collector:

   ```sh
   docker compose up -d web
   ```

## Logs and health

Logs:

```sh
docker compose logs -f web
```

Two kinds of line show up there:

- `entrypoint: ...` lines (plain text, on stderr): migrations, the import check, `starting the collector`,
  `backups scheduled daily at 04:00 UTC`, `backup written <path>` / `backup failed (<code>)`, and
  `collector exited with <code>` when the collector stops. A collector exit does not stop the web app.
- The collector's JSON lines on stdout: one object per line with `level` (`INFO`, `WARN`, `ERROR`) and `msg`, plus
  the fields of the event. Filter them with `grep '"level":"ERROR"'` or a JSON tool.

Health:

- `GET /health` answers `200 {"status":"ok"}` while the database answers and `503` when it does not. Use it for the
  container or load-balancer check.

  ```sh
  curl -fsS http://localhost:8080/health
  ```

- `GET /api/health` reports freshness: `lastImportAt` (latest `data_runs` import), `lastCollectorPassAt` (latest
  collector pass, `null` before the first one) and `staleAfterHours` (`STALE_AFTER_HOURS`). When `lastCollectorPassAt`
  is older than `staleAfterHours`, the prices on the site are stale: check the collector lines in the logs.

## AODP quotas

The Albion Online Data Project (AODP) API publishes public limits of 180 requests per minute and 300 requests per
rolling 5 minutes. The collector stays under both with its defaults:

- `AODP_MAX_RPM=120` (under 180 per minute);
- `AODP_MAX_PER_5MIN=250` (under 300 per 5 minutes).

Both caps are enforced by one limiter for the whole collector process, so all servers in `AODP_SERVERS`
(`europe`, `west`, `east`) share the budget: adding a server does not add requests per minute. Raising a cap above
the public limits risks throttling of the whole collector.

Each pass polls every server in `AODP_SERVERS` for the items that are due, and `COLLECTOR_PASS_SECONDS` (default `300`)
is the time between pass starts. A request that gets a 429 or 5xx answer is retried with backoff; after 5 failures the
batch is skipped and counted as a skipped batch in the pass.
