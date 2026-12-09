# Deploying on Railway

How the owner runs Albion Companion on [Railway](https://railway.com), from the repository's `Dockerfile`. The
operations commands for other hosts are in [docs/operations.md](operations.md); the configuration table is in
[docs/architecture.md](architecture.md). Nothing here changes the repository: the settings live in the Railway dashboard.

## Overview

Railway runs one service built from the `Dockerfile` at the repository root. That single container holds everything
the app needs:

- the web app (`bun build/index.js`) on the port Railway injects as `$PORT`;
- PostgreSQL 16, started by `docker/entrypoint.sh` (`START_POSTGRES=1`, the default), with its data in
  `/var/lib/postgresql/data`;
- the collector (`build/collector`), which polls the AODP price API in the background;
- the daily backup loop, which writes `pg_dump` files to `/var/lib/postgresql/backups` at 04:00 UTC.

Two things live outside the container and survive redeploys: one **volume** mounted at `/var/lib/postgresql`, which holds
the database, the backups and the ao-bin-dumps checkout. The public URL is a Railway-generated domain. Railway allows one
volume per service, which is why the data directory and the backup directory both sit under that one mount point.

If you prefer a managed database, see the alternative in [Data and volume](#data-and-volume). It replaces the bundled
PostgreSQL with a Railway Postgres service; the web service still runs the same image.

## Create the service

1. In the Railway dashboard, click **New Project**, then **Deploy from GitHub repo** and pick the repository. Railway
   builds the image on every push to `main` from then on.
   Alternatively, from a checkout on your machine, install the Railway CLI, run `railway login`, then
   `railway init` (new project) and `railway up` to upload the checkout and build it.
2. Railway detects the `Dockerfile` at the repository root. Keep the builder set to **Dockerfile** and the root
   directory at `/` (no `railway.json` or `railway.toml` is needed; the settings below are made in the dashboard).
3. The first build compiles the web app, the Go collector and the runtime image. It takes several minutes. The service
   fails its first health check until the entrypoint has migrated the database and imported the bundled sample, so
   keep the settings below in place before you expect a green deploy.

## Settings

Open the service, then its **Settings** tab:

- **Deploy → Healthcheck Path**: `/health`. The app answers `200 {"status":"ok"}` once the database answers, and `503`
  while it does not. On the first start, migrations and the sample import run before the app listens, so if the
  deploy is marked unhealthy, raise **Healthcheck Timeout** (Railway's default is 300 seconds).
- **Networking → Public Networking → Generate Domain**: creates the `*.up.railway.app` address. Railway routes it to the
  port the app listens on. The app reads `$PORT`, which Railway injects; never set `PORT` to a fixed value such as `8080`
  on Railway, or traffic will not reach the app.
- **Deploy → Restart Policy**: `On Failure`, so a crashed web process is restarted. A `DUMPS_DIR` pointing at a missing
  folder also crashes the start-up (see Troubleshooting), and the restart policy then retries it.

Add the volume in the same service (see [Data and volume](#data-and-volume)) before the first real deploy.

## Variables

Set these in the service's **Variables** tab. Every name below is in the configuration table of
[docs/architecture.md](architecture.md) or the table in [docs/operations.md](operations.md). "Leave unset" means the
default in that table is what you want on Railway.

| Variable | Value on Railway | Why |
| --- | --- | --- |
| `DATABASE_URL` | leave unset (bundled PostgreSQL). With the Railway Postgres alternative: `${{Postgres.DATABASE_URL}}` | Unset, the entrypoint points the app at the bundled server. The reference is only for the alternative in Data and volume. |
| `PORT` | leave unset | Railway injects `$PORT` and the app listens on it. Setting a fixed port breaks the public domain. |
| `DEFAULT_SERVER` | leave unset (`europe`) | Server shown to visitors without a `server` cookie. Change only if most visitors play on `west` or `east`. |
| `STALE_AFTER_HOURS` | leave unset (`6`) | Age after which prices and the last import show as stale. |
| `PRICE_CACHE_SECONDS` | never set (test only; leave unset, default `120`) | Setting `0` disables the price cache and is for tests. Production keeps the default. |
| `DUMPS_DIR` | leave unset on the first deploy; then `/var/lib/postgresql/ao-bin-dumps` | Importer input. Unset, the bundled sample is imported. Set it after the dumps are cloned into the volume (see Data and volume). |
| `AODP_SERVERS` | leave unset (`europe`), or a comma list such as `europe,west,east` | Servers the collector polls on every pass. |
| `AODP_BASE_URL_EUROPE` | leave unset | Public AODP endpoint for Europe. The tests point it at a fake. |
| `AODP_BASE_URL_WEST` | leave unset | Public AODP endpoint for West. The tests point it at a fake. |
| `AODP_BASE_URL_EAST` | leave unset | Public AODP endpoint for East. The tests point it at a fake. |
| `AODP_MAX_RPM` | leave unset (`120`) | Collector cap per minute, below the public 180 per minute. Raising it risks throttling. |
| `AODP_MAX_PER_5MIN` | leave unset (`250`) | Collector cap per rolling 5 minutes, below the public 300. |
| `COLLECTOR_PASS_SECONDS` | leave unset (`300`) | Time between collector pass starts. |
| `COLLECTOR_ONCE` | never set (test only) | `1` runs one pass and exits, so prices stop updating after that pass. |
| `COLLECTOR_PASSES` | never set (test only) | Runs n passes then exits; `0` means forever, which is what production needs. |
| `COLLECTOR_CLOCK_SCALE` | never set (test only) | Speeds up the limiter and pass interval for tests; production runs at real time. |
| `COLLECTOR_ENABLED` | leave unset (`1`) | Entrypoint starts the collector in the background. |
| `START_POSTGRES` | leave unset (`1`) for the bundled database; `0` with the Railway Postgres alternative | `1` starts PostgreSQL inside the container; `0` uses `DATABASE_URL` as is. |
| `BACKUP_ENABLED` | leave unset (`1`) | Entrypoint runs `scripts/backup.sh` daily at 04:00 UTC. |
| `BACKUP_DIR` | leave unset (`/var/lib/postgresql/backups`) | Backup files `albion-YYYY-MM-DD.dump`, 7 newest kept. This path is inside the volume. |

`APP_DIR`, `PGDATA`, `PG_BIN`, `PG_USER` and `PG_DB` are set by the image: leave them unset.

## Data and volume

The container filesystem is replaced on every deploy, so everything that must survive lives on a volume.

1. In the service, add a **Volume** and set its mount path to `/var/lib/postgresql`. Railway allows one volume per
   service. This single mount holds:
   - `/var/lib/postgresql/data`: the PostgreSQL data directory (`PGDATA`), initialised on the first start;
   - `/var/lib/postgresql/backups`: the daily dumps (`BACKUP_DIR`);
   - `/var/lib/postgresql/ao-bin-dumps`: the ao-bin-dumps checkout the importer reads (see below).
2. First deploy: leave `DUMPS_DIR` unset. The entrypoint imports the bundled sample, so the app has items and starts.
3. Load the real game data. There is no host mount on Railway, and the runtime image has no `git` or `curl`, so do not
   clone inside the container. Clone the checkout on your own machine, then stream it into the volume through
   `railway ssh` as a tar archive (`tar` is in the image):

   ```sh
   git clone https://github.com/ao-data/ao-bin-dumps ~/ao-bin-dumps
   tar -C ~ -czf - ao-bin-dumps | railway ssh 'mkdir -p /var/lib/postgresql && tar -xzf - -C /var/lib/postgresql'
   ```

   This pipes the archive into the remote command's stdin. Confirm that your Railway CLI version forwards stdin through
   `railway ssh` (check that `/var/lib/postgresql/ao-bin-dumps` exists with `railway ssh ls /var/lib/postgresql` before
   going on) before relying on it. To update the dumps later, repeat the command with a fresh clone.
4. Set the variable `DUMPS_DIR` to `/var/lib/postgresql/ao-bin-dumps` in the Variables tab. Redeploying then keeps the
   same data path.
5. Run the importer by hand, as [docs/operations.md](operations.md#first-import) describes for a database that already
   has items. It is idempotent: it upserts items, replaces recipes and reloads the game constants. The entrypoint
   exports `DATABASE_URL` and `DUMPS_DIR` only inside its own process, so a `railway ssh` shell does not have them, and
   the importer's built-in `DATABASE_URL` fallback names a role that does not exist. Pass both explicitly. The bundled
   server accepts the `postgres` user over trust auth on `127.0.0.1:5432`, database `albion`. From the `railway ssh`
   shell:

   ```sh
   cd /app && DATABASE_URL=postgres://postgres@127.0.0.1:5432/albion DUMPS_DIR=/var/lib/postgresql/ao-bin-dumps bun importer/index.ts
   ```

   The importer exits 1 with one line on stderr when `DUMPS_DIR` is wrong; fix the path and run it again.
   (With the Railway Postgres alternative, use the database's URL instead of the bundled one.)

On later deploys the entrypoint runs `bun importer/index.ts --if-empty`, which skips the import because `items` has
rows. Repeat steps 3 and 5 only after a new ao-bin-dumps release: re-clone on your machine, stream the fresh checkout into the
volume (the `tar` command replaces the old directory's files), then run the importer.

**Backups.** The bundled backup loop runs `pg_dump` against `DATABASE_URL` every day and keeps the 7 newest files in the
volume. A volume is not a backup on its own: copy the dumps off the service regularly (for example with `railway ssh`
and `cat` into a file on your machine). To restore, follow the steps in [docs/operations.md](operations.md#backup-and-restore),
using `scripts/restore.sh` from `railway ssh`. As with the importer, the `railway ssh` shell does not inherit `DATABASE_URL`,
so set it on the command, for example `DATABASE_URL=postgres://postgres@127.0.0.1:5432/albion scripts/restore.sh
/var/lib/postgresql/backups/albion-YYYY-MM-DD.dump` (the bundled server, as in Data and volume step 5).

**Alternative: Railway Postgres.** Instead of the bundled database, add a Railway **Postgres** service to the project.
Set `START_POSTGRES` to `0` and `DATABASE_URL` to `${{Postgres.DATABASE_URL}}` on the web service. The app then uses the
managed database over Railway's private network, and the bundled `PGDATA` is not used. The backup loop still runs
`pg_dump` against `DATABASE_URL`, so a second copy lands in the volume, but Railway's own Postgres backups are the
recovery path to rely on for that database. Keep the volume anyway: the ao-bin-dumps checkout and the dump copies live there.

## Deploy an update

A push to `main` redeploys the service: Railway builds the `Dockerfile` again, the new container runs the entrypoint
(migrations, then the `--if-empty` import, which skips), starts the collector and serves traffic once `/health`
answers 200. The volume keeps the data across the deploy.

To read what the container did, use the CLI from a checkout linked to the project (`railway link`):

```sh
railway logs
```

The `entrypoint:` lines are printed when the container starts, so they are in the runtime (deploy) logs: `railway logs`,
or the deployment's **Deploy Logs** view. Look for them (`applying migrations`, `importing ... if items is empty`,
`starting the collector`, `starting the web app on port`) and for JSON lines with `"level":"ERROR"`. The build log in the
service's **Deployments** tab only shows Docker build errors.

To roll back, open the service's **Deployments** tab, pick the last healthy deployment, and choose **Redeploy**. The
database schema is not rolled back: migrations only move forward, so a rollback to an older image is safe only when the
newer deploy did not add a migration.

## Troubleshooting

- **Deploy stays unhealthy, `/health` times out.** The first start migrates and imports the sample before the app
  listens. Check `railway logs` for the last `entrypoint:` line. If it stopped at `applying migrations`, the database is
  not reachable: with the bundled database, check that the volume is mounted at `/var/lib/postgresql`; with the Railway
  Postgres alternative, check that `DATABASE_URL` is `${{Postgres.DATABASE_URL}}` and `START_POSTGRES=0`. If the app is
  only slow to start, raise the healthcheck timeout in Settings.
- **Data is gone after a redeploy.** The volume was not attached, or it was mounted at another path. The data lives under
  `/var/lib/postgresql` only. Add or fix the volume at that path, then redeploy; the database is initialised again, so
  restore from a dump (see Data and volume) and repeat the import. Without a volume nothing survives a deploy.
- **The entrypoint exits right after the import line, and the service restarts.** `DUMPS_DIR` points at a folder that
  does not exist, or the dumps are not cloned yet. The importer fails and the entrypoint stops (`set -e`). Unset
  `DUMPS_DIR` to get the bundled sample back, or clone the checkout into the volume first.
- **Form posts (the Forge, Armory save and watchlist forms) return 403.** The app rejects a form POST
  whose `Origin` host differs from the host it is served on. Open the app on the domain Railway generated (or your custom
  domain once it is added under Networking), not another host name. `ORIGIN` and `PROTOCOL_HEADER` are not used by this
  app: leave them unset.
- **The public URL answers 502 or “Application failed to respond”.** The app is not listening on the port Railway routes
  to. Remove any fixed `PORT` variable so Railway's injected `$PORT` is used, then redeploy.
- **Prices look stale on the site.** The collector is not running or is failing. Look for `collector exited with` and for
  `"level":"ERROR"` lines in `railway logs`, and check `/api/health` (`lastCollectorPassAt`). `COLLECTOR_ENABLED` must not
  be `0`.
