# core

Application-wide configuration and Celery worker initialization.

## Files

### `config.py`
Pydantic `Settings` class loaded from repository-root and backend `.env` / `.env.local` files. Exposes:
- `REDIS_URL` — broker and backend for Celery.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` — OAuth and Google Identity credentials.
- `DATABASE_URL` — runtime Postgres connection string (no `SUPERUSER`/`BYPASSRLS`/`CREATEROLE`, not the owner of the database, schema `public` or its tables, not a member of a privileged or `pg_*_all_data`/`pg_*_server_*` role). The API and worker refuse to start otherwise (`app.db.runtime_role`).
- `DB_POOL_MIN_SIZE`, `DB_POOL_MAX_SIZE`, `DB_POOL_TIMEOUT`, `DB_POOL_MAX_IDLE`, `DB_POOL_MAX_LIFETIME` — per-process runtime connection pool sizing and timeouts (`app/db/pool.py`, defaults 1 / 10 / 10 s / 300 s / 1800 s).
- `EVENT_COUNTER_LOCK_TIMEOUT_MS` — longest a public search or download waits for the event row lock to record its analytics counter before skipping it (`app/services/event_face_store.py`, default 200 ms).
- `DATABASE_URL_UNPOOLED` — direct unpooled Postgres connection string for schema DDL and bulk migrations.
- `DATABASE_ADMIN_URL` — optional owner/migration connection string for CLI provisioning scripts.
- `APP_BASE_DOMAIN` — base domain used when deriving client subdomain links (e.g., `localhost` or `facematch.com`).
- `HUB_HOSTS` — JSON list of root hostnames that serve the Face Match Business Hub (`is_hub_host(hostname)`).
- `SESSION_COOKIE_SECURE` — enforces `__Host-` secure HTTPS cookies and HTTPS `Origin` in production (`true`); can be set to `false` for local HTTP `*.localhost` development.
- `ORIGIN_VERIFY_SECRETS` — JSON list of shared secrets accepted in the `X-Origin-Verify` origin header (`app/api/origin_gate.py`). Empty (default) disables the check for local development; each entry must be at least 32 ASCII characters or the process refuses to start. Production receives it from SSM (ADR-015).
- `API_V1_STR` — API path prefix.
- `ALLOWED_ORIGINS` — CORS origin whitelist.
- `THUMBNAIL_CACHE_DIR` — disk directory caching generated `thumb` and `preview` JPEG files.
- `PREWARM_THUMBNAILS_ON_SEARCH` — toggles whether search offers matched thumbnails to the process-wide prewarm queue. Visible thumbnail requests continue fetching on cache misses when disabled.
- `DRIVE_*` — centralized Google Drive endpoint templates.

### `celery_app.py`
Creates and configures the shared `celery_app` instance, registering the background tasks in `app.workers.event_drive_tasks`. Celery Beat schedules Drive reconciliation every five seconds.

A `worker_init` receiver (`refuse_unsafe_runtime_role`) runs `assert_safe_runtime_role(settings.DATABASE_URL)` once in the main worker process before the pool and consumer start; on any failure it logs the reason at `CRITICAL` and raises `SystemExit(1)`. `worker_init` is used because Celery's signal dispatcher swallows ordinary exceptions from receivers, and a failure in `worker_process_init` would only kill pool children (which the parent respawns) instead of stopping the worker.

A `worker_process_shutdown` receiver (`close_database_pools`) closes the child's runtime connection pools when a pool child exits (for example after `worker_max_tasks_per_child`). Each prefork child builds its own pool on first use (`app/db/pool.py`), so the worker holds at most `DB_POOL_MAX_SIZE` connections per child.

**Key settings:**

| Setting                     | Value | Effect                                                      |
|-----------------------------|-------|-------------------------------------------------------------|
| `worker_prefetch_multiplier`| `1`   | Each worker only holds 1 task at a time — no pile-up        |
| `worker_max_tasks_per_child`| `50`  | Worker process is recycled after 50 tasks — prevents memory growth |
| `task_acks_late`            | `True`| Task is only ack'd after completion — re-queued if worker crashes |
| `task_reject_on_worker_lost`| `True`| Pairs with `task_acks_late` to ensure re-queue on crash     |
| `task_soft_time_limit`      | `360` | Raises `SoftTimeLimitExceeded` after 360 s — allows cleanup |
| `task_time_limit`           | `420` | Hard kills the task after 420 s — last resort               |

FRONTEND_DIST selects a compiled frontend directory for same-origin web deployments.

The Siqui pilot sets PUBLIC_SEARCH_PRIMARY_DISTANCE to 0.50 (exclusive) and PUBLIC_SEARCH_MAX_DISTANCE to 0.55 (inclusive). The server applies the lower of the requested tolerance and its configured maximum. Both thresholds are provisional pending labeled event validation. Other deployments retain the ADR-011 defaults.
