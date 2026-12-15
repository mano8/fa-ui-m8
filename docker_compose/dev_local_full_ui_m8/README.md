# dev_local_full_ui_m8

Local dev stack for the **full M8 platform** behind one Traefik entry point:
`auth_user_service` (issuer) + `media_service` + `prompt_engine_service` +
`reparto_service`, plus the async workers and infrastructure.

Same hardened posture as the media hardened stack (PostgreSQL 18, two Redis
instances (auth + media), SeaweedFS (S3 object storage), ClamAV, Traefik,
Prometheus, Grafana, RS256/JWKS auth, container hardening, network
segmentation), with two developer conveniences: **all application services
are built from local source** (the sibling repos `../../../fa-auth-m8`,
`../../../media-service-m8`, `../../../media-worker-m8`,
`../../../prompt-engine-m8`, `../../../reparto-docente-m8`) instead of
pulling published images, and **the storage S3 gateway is published on
loopback** (`127.0.0.1:9005`) for host access.

> **There is no UI container in this stack.** The Astro/Starlight host runs from
> [`../../app`](../../app) with `npm run dev` on `http://localhost:4321` and calls
> the services through Traefik on `:9000`. For a stack that serves the built
> static UI from a container, use [`../hardened_ui_m8`](../hardened_ui_m8).
>
> For a reparto-only stack (just `auth_user_service` + `reparto_service`, no
> media/storage/scan/worker/prompt components), use
> [`reparto-docente-m8/docker_compose/dev_reparto_m8`](../../../reparto-docente-m8/docker_compose/dev_reparto_m8).

## Architecture

```text
Browser  ──►  npm run dev  :4321   (Astro/Starlight host, ../../app)
       |
       v
  Traefik :9000
       | app_net
       +--> /user/*    -> auth_user_service :8000     (RS256 issuer)
       +--> /media/*   -> media_service :8000         (RS256 consumer via JWKS)
       +--> /prompt/*  -> prompt_engine_service :8000 (RS256 consumer via JWKS)
       +--> /reparto/* -> reparto_service :8000       (RS256 consumer via JWKS)

  reparto_service
       +--> PostgreSQL (reparto_db) on data_net
       +--> auth_user_service private API (HTTP introspection) for token revocation

  prompt_engine_service
       +--> PostgreSQL (prompt_engine_db) on data_net
       +--> auth_user_service private API (HTTP introspection) for token revocation

  media_service
       +--> PostgreSQL (media_db) on data_net
       +--> auth_user_service private API (HTTP introspection) for token revocation
       +--> Media Redis on data_net for queues/rate limits/cache
       +--> Object storage (SeaweedFS) on data_net
```

`app_net` is external-facing for Traefik, app services, and observability.
Traefik holds the fixed address `172.16.0.2` on it, and every other container
gets one from `172.16.1.0/24`. `auth.env` sets `TRUSTED_PROXY_IPS=172.16.0.2/32`,
so the auth service reads `X-Forwarded-For` only from Traefik and no sibling
container can choose its own client IP.
`data_net` is internal and has no gateway; DB, Redis, and object storage are
not exposed through that network (the storage backend additionally publishes
one loopback-only host port, the S3 gateway, for dev convenience — its
admin/filer surfaces stay loopback-bound *inside* the container and are never
published).

> **Token revocation:** consumers do **not** connect to the auth Redis. In
> `stateful` mode each consumer queries the auth service's private introspection
> endpoint (`INTROSPECTION_URL` → `/user/private/v1/jti-status`) over HTTP. The
> auth Redis (`redis_cache`) is used only by `auth_user_service`.

## Services

| Service | Image/build | Local access |
| --- | --- | --- |
| traefik | `traefik:v3.7.5` | `:8000`, `:4430`, `127.0.0.1:9000`, `127.0.0.1:8080` |
| auth_user_service | local `../../../fa-auth-m8` build | `/user` via Traefik |
| media_service | local `../../../media-service-m8` build | `/media` via Traefik |
| media_service_worker | local `../../../media-service-m8` build (arq command override) | internal — no port; lifecycle/outbox crons |
| media_worker | local `../../../media-worker-m8` build | internal — enqueue-driven (scan + variants) |
| prompt_engine_service | local `../../../prompt-engine-m8` build | `/prompt` via Traefik |
| reparto_service | local `../../../reparto-docente-m8` build | `/reparto` via Traefik |
| clamav | `clamav/clamav:1.5-debian13-slim` | internal `scan_net` only |
| m8_db | `postgres:18.4-alpine` | internal data network |
| redis_cache | `redis:8.8.0-alpine` | auth Redis — internal data network |
| media_redis_cache | `redis:8.8.0-alpine` | media Redis — internal data network |
| storage-config | `alpine:3.21.3` | one-shot: writes the SeaweedFS identity table (no host port) |
| storage | `chrislusf/seaweedfs:4.45` | `127.0.0.1:9005` S3 gateway (admin surfaces loopback-bound inside the container) |
| storage-init | `amazon/aws-cli:2.36.40` | one-shot: buckets + per-bucket CORS |
| prometheus | `ubuntu/prometheus:3.11-26.04_stable` | `127.0.0.1:9090` |
| grafana | `grafana/grafana:13.1.0-25530058790` | `127.0.0.1:3000` |

A one-shot `cert-init` (`alpine:3.21.3`) generates local TLS certs before
Traefik starts.

## Setup

From `docker_compose/dev_local_full_ui_m8`:

```sh
cp .env.example .env
cp auth.env.example auth.env
cp media.env.example media.env
cp worker.env.example worker.env
cp prompt.env.example prompt.env
cp reparto.env.example reparto.env
cp grafana.env.example grafana.env
cp test.env.example test.env   # live-test runner config (edit before running tests)
```

Edit `.env` (infrastructure / bootstrap):

```ini
DB_USER=<postgres-superuser>
DB_PASSWORD=<postgres-superuser-password>
AUTH_DB_USER=<auth-db-user>
AUTH_DB_PASSWORD=<auth-db-password>
AUTH_DB_NAME=auth_db
MEDIA_DB_USER=<media-db-user>
MEDIA_DB_PASSWORD=<media-db-password>
MEDIA_DB_NAME=media_db
PROMPT_DB_USER=<prompt-db-user>
PROMPT_DB_PASSWORD=<prompt-db-password>
PROMPT_DB_NAME=prompt_engine_db
REPARTO_DB_USER=<reparto-db-user>
REPARTO_DB_PASSWORD=<reparto-db-password>
REPARTO_DB_NAME=reparto_db
REDIS_PASSWORD=<auth-redis-password>
MEDIA_REDIS_PASSWORD=<media-redis-password>
S3_ROOT_USER=<storage-root-user>
S3_ROOT_PASSWORD=<storage-root-password>
S3_CORS_ALLOW_ORIGIN=http://localhost:4321,http://localhost:5173,http://localhost:9000
```

`init-db.sh` provisions a per-service PostgreSQL user + database from each
`*_DB_*` triplet on first volume init. Each service then connects with the
generic `DB_USER` / `DB_PASSWORD` / `DB_DATABASE` names in its own env file:

- `auth.env` → `AUTH_DB_*`, plus `REDIS_PASSWORD` to match `.env` (only
  `auth_user_service` connects to the auth Redis).
- `media.env` → `MEDIA_DB_*`, plus the `MEDIA_REDIS_*` and `S3_*` values.
- `prompt.env` → `PROMPT_DB_*`:

  ```ini
  DB_DATABASE=prompt_engine_db
  DB_USER=<same-as-PROMPT_DB_USER>
  DB_PASSWORD=<same-as-PROMPT_DB_PASSWORD>
  ```

- `reparto.env` → `REPARTO_DB_*`:

  ```ini
  DB_DATABASE=reparto_db
  DB_USER=<same-as-REPARTO_DB_USER>
  DB_PASSWORD=<same-as-REPARTO_DB_PASSWORD>
  ```

The `storage-config` one-shot writes the SeaweedFS identity table from
`media.env`'s `S3_ACCESS_KEY` / `S3_SECRET_KEY` (the scoped `media-rw`
identity, not the `S3_ROOT_USER` admin identity). `prompt_engine_service` and
`reparto_service` use no object storage.

### Secure-by-default settings (auth-sdk-m8 2.1.1)

`auth.env`, `media.env`, `prompt.env`, and `reparto.env` each ship with two
boot-required blocks. Leaving them unset makes the service **fail closed** at
startup:

- **`TOKEN_ISSUER` / `TOKEN_AUDIENCE`** — required because
  `TOKEN_STRICT_VALIDATION` defaults to `true`. A single issuer stamps **one**
  audience shared by every consumer, so use identical `TOKEN_ISSUER` /
  `TOKEN_AUDIENCE` values across every env file (opt out with
  `TOKEN_STRICT_VALIDATION=false` for local-only experiments).
- **`EVENT_SIGNING_KEY`** — required because `EVENT_SIGNING_ENABLED` defaults to
  `true`. Use the **same** key in `auth.env` and every consumer. It signs and
  verifies the auth event-stream payloads delivered over fa-auth's private SSE
  bridge (each consumer evicts its validation cache early); set
  `EVENT_SIGNING_ENABLED=false` everywhere to disable signing entirely.

Every consumer uses the per-consumer private-auth model: `prompt.env` sets
`INTERNAL_CLIENT_ID=prompt-engine-service`, `media.env` sets
`INTERNAL_CLIENT_ID=media-service`, and `reparto.env` sets
`INTERNAL_CLIENT_ID=reparto-service`. **All ids must be registered** in
`auth.env`'s `PRIVATE_API_CONSUMERS`, each with a secret equal to that consumer's
`PRIVATE_API_SECRET`.

Initialize keys and local certificates:

```sh
bash init.sh
```

Re-running this on a stack that already has a keypair does not regenerate it,
but it does re-check `ACCESS_KEY_ID` against the mounted key and re-binds it
(with a `NOTE:`) if the two have drifted apart, instead of skipping silently.
Use `--rotate-keys` to actually generate a new keypair with the JWKS overlap
window.

On Windows, run this from Git Bash. Start the stack:

```sh
docker compose up -d --build
```

## Running the UI against this stack

The stack serves the APIs only. Run the Astro host from
[`../../app`](../../app):

```sh
cd ../../app
cp .env.example .env     # then set the PUBLIC_* bases below
npm install
npm run dev              # https://<LAN-IP>:4321 when DEV_HTTPS_* is configured
```

Because the dev server has no proxy, point each plugin at Traefik's absolute
LAN TLS origin. Set `M8_LAN_IP` in this directory's `.env`, rotate the local
certificate, and use the same address in each service's `FRONTEND_HOST` and
`BACKEND_CORS_ORIGINS`:

```ini
PUBLIC_SITE_URL=https://192.168.1.36:4321
DEV_HTTPS_CERT_FILE=../docker_compose/dev_local_full_ui_m8/traefik/certs/local.crt
DEV_HTTPS_KEY_FILE=../docker_compose/dev_local_full_ui_m8/traefik/certs/local.key
PUBLIC_AUTH_API_BASE=https://192.168.1.36:4430/user
PUBLIC_MEDIA_API_BASE=https://192.168.1.36:4430/media
PUBLIC_MEDIA_STORAGE_ORIGIN=https://192.168.1.36:4430
PUBLIC_PROMPT_API_BASE=https://192.168.1.36:4430/prompt
PUBLIC_REPARTO_API_BASE=https://192.168.1.36:4430/reparto
```

After changing `M8_LAN_IP`, run `bash init.sh --rotate-certs`, then recreate
the API services so they reload their env files. A LAN client must trust the
mkcert development CA (or explicitly accept the self-signed certificate).

Each `PUBLIC_*_API_BASE` is also that plugin's **on/off gate**: unset it and the
integration is never loaded, so the routes and nav entries do not exist. Enabling
a plugin is `npm install <package>` **plus** its env var — see
[`../../app/README.md`](../../app/README.md) for the deployment contract, the
reparto route map and the three-stage workflow.

> The production Content-Security-Policy is a **no-op under `astro dev`**. It
> applies to `npm run build` / `npm run preview` only.

## URLs

| What | URL |
| --- | --- |
| UI (dev server) | `https://192.168.1.36:4321` |
| Auth docs | `http://localhost:9000/user/docs` |
| Media docs | `http://localhost:9000/media/docs` |
| Prompt docs | `http://localhost:9000/prompt/docs` |
| Reparto docs | `http://localhost:9000/reparto/docs` |
| JWKS | `http://localhost:9000/user/.well-known/jwks.json` |
| Reparto health | `http://localhost:9000/reparto/health/` |
| Prompt health | `http://localhost:9000/prompt/health/` |
| Media metrics | `http://localhost:9000/media/metrics` |
| Traefik dashboard | `http://localhost:8080` |
| Prometheus | `http://localhost:9090` |
| Grafana | `http://localhost:3000` |
| Storage S3 API | `http://127.0.0.1:9005` |

The public `/user`, `/media`, `/prompt`, and `/reparto` routers accept LAN
hostnames on port 4430 while retaining their private/metrics path exclusions.
Presigned object transfers also use that TLS origin, through the
`storage-public-router` catch-all; the storage backend's admin/filer surfaces
are unreachable through Traefik (or any sibling) because the boot command
binds them to the container's own loopback, and the two liveness-only paths
the S3 gateway itself serves (`/healthz`, `/status`) remain excluded from the
public router.

## Observability

Prometheus scrapes (when `METRICS_ENABLED=true` on each service):

| Job | Target | Path |
| --- | --- | --- |
| traefik | `traefik:8082` | built-in metrics |
| auth_user_service | `auth_user_service:8000` | `/user/metrics` |
| media_service | `media_service:8000` | `/media/metrics` |

`prompt_engine_service` and `reparto_service` expose `/prompt/metrics` and
`/reparto/metrics` but have no scrape job configured here; add one to
[`prometheus/prometheus.yml`](prometheus/prometheus.yml) if you need them.

Grafana uses the local Prometheus datasource; default credentials come from
`grafana.env`.

## Configuration Notes

- `.env` is infrastructure/bootstrap config. It provisions `AUTH_DB_*`,
  `MEDIA_DB_*`, `PROMPT_DB_*`, and `REPARTO_DB_*` through
  `../shared/db_init/init-db.sh`, and supplies the Redis passwords used by
  `redis_cache` / `media_redis_cache` and the storage admin identity
  (`S3_ROOT_USER` / `S3_ROOT_PASSWORD`) read by `storage-config` /
  `storage-init` via `env_file`. `storage-init`'s `S3_CORS_ALLOW_ORIGIN` is
  overridden directly in its compose `environment:` block (not read from
  `.env`) so the optional `M8_LAN_IP` origin can be interpolated.
- `auth.env`, `media.env`, `prompt.env`, and `reparto.env` are runtime
  application configs consumed by `fastapi-m8` / `auth-sdk-m8`. They use generic
  `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` — do **not** replace those with the
  `*_DB_*` names.
- Only `auth_user_service` connects to the auth Redis (`redis_cache`). Consumers
  reach the auth service over HTTP (`INTROSPECTION_URL`) for revocation.
- `.env`, `auth.env`, `media.env`, `worker.env`, `prompt.env`, `reparto.env`,
  `grafana.env`, and `test.env` hold secrets and are git-ignored (`*.env`); only
  the `*.example` files are tracked.
- Service base paths: auth `/user`, media `/media`, prompt `/prompt`, reparto
  `/reparto`.
- `app_net` / `scan_net` / `clamav_egress` carry **no** explicit `name:` —
  Compose project-prefixes each one, so this stack never shares a network
  with another project. Two compose projects must never declare the same
  literal `networks.*.name`: an explicit name is external and Docker treats
  it as shared, so whichever project boots first "owns" it and the second
  silently attaches, letting Docker DNS resolve a service name (e.g.
  `auth_user_service`) to **either** stack's container. See
  `.workspace/plans/stack/analysis/audit-fa-auth-jwks-kid-key-binding-2026-09-08.md`
  §0.2 for the measured collision this caused.

## Database reset (reparto)

Resetting is destructive — it deletes every service's data, not just reparto's:

```sh
bash init.sh --reset-db --yes
rm -f shared_migrations/reparto_docentes/versions/*.py
docker compose up -d
```

`--reset-db` removes `db_data/` even when PostgreSQL owns it as the container
uid — it falls back to a throwaway root container, so no manual `sudo rm` is
needed on WSL2/Linux bind mounts. On every run `init.sh` also enforces
`chmod 600` on each runtime `*.env` file and private key.

The second command is what makes it a **clean** reparto reset. Alembic revisions
are generated into the mounted `shared_migrations/` volume, which survives
`--reset-db`; leaving stale revision files behind replays an old schema onto the
new database. With the directory cleared, `reparto_service`'s bootstrap
autogenerates a single revision from the current models and applies it — 22
reparto tables, all empty. Restarting the service afterwards must generate **no**
further revision; if it does, the schema and the models have drifted.

### Example data

`reparto.env` ships `SEED_EXAMPLE_DATA=false`. Set it to `true` before
`docker compose up` and the bootstrap inserts one worked Matemáticas department
— classroom stages, teaching groups, subjects, the group-subject matrix,
participants and the leadership hour allocation — sized so that its plan
balances at exactly 120 group hours and 124 teacher hours once materialised.

It is **stage 1 only**: no plan, activity, requirement or assignment is seeded,
so the three-stage walk-through below still has to be performed. The seed runs
only when the domain holds no assignment process at all, so a restart is a no-op
and it can never collide with existing data. It links no auth user and claims no
real identity. Leave it `false` anywhere real.

## Live security tests

`test.env` configures the `security-tests-m8` runner (see
[`../shared_live_tests`](../shared_live_tests) for the pytest example). Point
`LIVE_TEST_SVC_BASE` / `LIVE_TEST_PRIVATE_API_CLIENT_ID` at the consumer you want
to exercise, or list several in `LIVE_TEST_SVC_BASES` /
`LIVE_TEST_PROTECTED_ENDPOINTS`. Use a dedicated test-only superuser — never
`FIRST_SUPERUSER`.

## Common Commands

```sh
docker compose config
docker compose up -d --build
docker compose ps
docker compose logs -f reparto_service
docker compose logs -f prompt_engine_service
docker compose logs -f media_service
docker compose exec m8_db psql -U <REPARTO_DB_USER> -d reparto_db
docker compose down
```

## Troubleshooting

**`changethis` rejection on startup**: replace placeholder values in `.env`,
`auth.env`, `media.env`, `prompt.env`, and `reparto.env`.

**`storage` or `grafana` cannot write its data directory**: Docker creates a
missing bind-mount source as `root:root`. The one-shot `storage-data-init` and
`grafana-init` services hand `seaweedfs/data` to `1000:1000` and `grafana/data`
to `472:0`, and `storage` and `grafana` wait for them, so no manual `chown` is
needed. Check `docker compose logs storage-data-init grafana-init`.

**Service exits at boot complaining about `EVENT_SIGNING_KEY` or
`TOKEN_ISSUER`/`TOKEN_AUDIENCE`**: these are required under auth-sdk-m8. Set them
identically across auth + every consumer, or set `EVENT_SIGNING_ENABLED=false` /
`TOKEN_STRICT_VALIDATION=false` for local-only runs.

**Reparto or prompt calls to the auth private API return 401**: confirm the env
file's `INTERNAL_CLIENT_ID` (`reparto-service` / `prompt-engine-service`) is
registered in `auth.env`'s `PRIVATE_API_CONSUMERS` with a secret equal to that
file's `PRIVATE_API_SECRET`.

**DB user authentication fails**: confirm each service env's `DB_USER` /
`DB_PASSWORD` match its `*_DB_*` triplet in `.env`. If `db_data/` already exists,
DB init will not rerun unless you reset it.

**The UI's reparto pages 404 or the nav group is missing**: `astro dev` reads
`PUBLIC_REPARTO_API_BASE` at start-up, and the package must be installed. Check
both, then restart the dev server.

**Browser requests to `/reparto` are blocked by CORS**: the dev server's origin
must appear in `reparto.env`'s `BACKEND_CORS_ORIGINS` (`http://localhost:4321` by
default; add the LAN origin when serving the meeting screen off-host).

<!-- env-files:start -->
## Environment files

Copy each template to the name after the arrow (`init.sh` does this where the
stack has one), then replace every `changethis`. Every key is documented in its
template; each secret carries a `# Value:` line with its minimum and maximum
length and allowed characters. Real env files are gitignored and never
committed.

- `.env.example` → `.env`, read by Compose itself (`${VAR}` interpolation) and
  the engine init scripts. Must be set: `DB_PASSWORD`, `AUTH_DB_USER`,
  `AUTH_DB_PASSWORD`, `MEDIA_DB_USER`, `MEDIA_DB_PASSWORD`, `PROMPT_DB_USER`,
  `PROMPT_DB_PASSWORD`, `REPARTO_DB_USER`, `REPARTO_DB_PASSWORD`,
  `REDIS_PASSWORD`, `MEDIA_REDIS_PASSWORD`, `S3_ROOT_USER`, `S3_ROOT_PASSWORD`.
- `auth.env.example` → `auth.env`, read by `auth_user_service`. Must be set:
  `DB_USER`, `DB_PASSWORD`, `REDIS_PASSWORD`, `ACCESS_KEY_ID`,
  `REFRESH_SECRET_KEY`, `FIRST_SUPERUSER_PASSWORD`, `PRIVATE_API_SECRET`,
  `SESSION_SECRET`, `TOKENS_ENCRYPTION_KEY`, `EVENT_SIGNING_KEY`.
- `grafana.env.example` → `grafana.env`, read by `grafana`. Must be set:
  `GF_SECURITY_ADMIN_PASSWORD`.
- `media.env.example` → `media.env`, read by `media_service`,
  `media_service_worker`, `storage-config`, `storage-init`. Must be set:
  `DB_USER`, `DB_PASSWORD`, `MEDIA_REDIS_PASSWORD`,
  `MEDIA_INTERNAL_SERVICE_TOKEN`, `MEDIA_SHARE_SIGNING_SECRET`, `S3_ACCESS_KEY`,
  `S3_SECRET_KEY`, `REFRESH_SECRET_KEY`, `PRIVATE_API_SECRET`,
  `EVENT_SIGNING_KEY`.
- `prompt.env.example` → `prompt.env`, read by `prompt_engine_service`. Must be
  set: `DB_USER`, `DB_PASSWORD`, `REFRESH_SECRET_KEY`, `PRIVATE_API_SECRET`,
  `EVENT_SIGNING_KEY`.
- `reparto.env.example` → `reparto.env`, read by `reparto_service`. Must be set:
  `DB_USER`, `DB_PASSWORD`, `REFRESH_SECRET_KEY`, `PRIVATE_API_SECRET`,
  `EVENT_SIGNING_KEY`.
- `test.env.example` → `test.env`, read by the live security tests
  (`shared_live_tests`), not a container. Must be set: `LIVE_TEST_ADMIN_EMAIL`,
  `LIVE_TEST_ADMIN_PASSWORD`, `LIVE_TEST_PRIVATE_API_SECRET`,
  `LIVE_TEST_REFRESH_SECRET_KEY`.
- `worker.env.example` → `worker.env`, read by `media_worker`. Must be set:
  `MEDIA_INTERNAL_SERVICE_TOKEN`, `MEDIA_REDIS_PASSWORD`, `S3_ACCESS_KEY`,
  `S3_SECRET_KEY`.

Generate a value that satisfies every secret rule (48 chars: upper, lower, digit
and `-`):

```sh
python - <<'EOF'
import secrets, string
alphabet = string.ascii_letters + string.digits
print("Aa1-" + "".join(secrets.choice(alphabet) for _ in range(44)))
EOF
```

Values must avoid spaces, `$`, `#`, quotes and backslashes: Compose interpolates
`$`, dotenv treats `#` as a comment, and several values are embedded in URLs,
JSON or the Redis ACL.
<!-- env-files:end -->
