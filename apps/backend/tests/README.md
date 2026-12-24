# Backend Tests

## Purpose
Automated test suite verifying tenant event Drive indexing, public event image delivery, thumbnail caching, tenant isolation (RLS), and the offline evaluation pipeline.

## Structure
- `test_event_recognition.py`: Single-face validation, upsample fallback, multiscale detection, overlap suppression, worker errors and offline scoring.
- `evaluation/`: Tests for offline evaluation metrics and benchmark evaluation pipelines.
- `test_event_drive_indexing.py`: Tests for Drive folder parsing and run-aware worker error classification and retry scheduling. The database suite covers the authenticated import flow, dispatch recovery and promotion.
- `test_image_cache.py`: Covers cached image delivery, the process-wide prewarm limit, visible-request priority, fetch deduplication, timeouts, temporary Drive failure, the prewarm toggle, and shutdown.
- `test_hub_and_public_events.py`: Hub listing, client auth gating, unowned-file rejection, and 404 assertions for retired anonymous legacy routes.
- `db/test_tenant_admin.py`: PostgreSQL tests for organizer admin API isolation between two tenants, roles, CSRF, RLS at the database layer (cross-tenant writes affect 0 rows, TRUNCATE denied), the exact authoritative runtime grant set from `provision_context`, invitations and the provisioning CLI.
- `db/test_runtime_role.py`: Startup runtime-role check: provisioned role accepted; owner/superuser, `BYPASSRLS`, `CREATEROLE`, member of a `BYPASSRLS` role, member of `pg_read_all_data`/`pg_write_all_data`/`pg_read_server_files`, database owner, member of the schema `public` owner, table owner and member of a table owner refused (throwaway roles and databases, dropped afterwards); API lifespan refusal; empty-URL message, connect-timeout default and Celery `worker_init` exit (these three run without a database).
- `test_db_pool.py`: Pool unit tests without a database: one pool per URL, re-creation after a PID change or fork without closing the inherited pool, settings wiring, empty-URL refusal, `connect_timeout` default, `DB_POOL_MIN_SIZE > DB_POOL_MAX_SIZE` refused, lifespan opens the pool at startup (startup fails if it cannot) and closes it even when the image cache close raises, `PoolTimeout` → `503`, and the search route reading the event off the event loop.
- `db/test_connection_pool.py`: With `DB_POOL_MAX_SIZE=1`, one physical connection is reused; tenant context is gone after exceptions, SQL errors, a caller-left open transaction or a terminated backend; alternating tenants only see their own rows; a warm image cache never serves closed-event or other-tenant files (image and search return `404`, including after an event is closed); a held connection with max 1 and a 0.3 s timeout makes a public route answer `503` + `Retry-After: 1`, then `200` after release; 80 concurrent image requests with max 2 all return `200` while sampled runtime backends never exceed 2.
- `test_branding.py`: palette contrast and logo processing unit tests.
- `test_brand_palette.py`: custom color validation and logo-derived palette suggestion tests.
- `test_origin_gate.py`: Origin secret gate (rejection before tenant resolution for HTTP and WebSocket, rotation with two secrets, header stripping), `https` scheme only for verified requests, `X-Forwarded-Host` never trusted, and startup refusal of weak secrets.
- `test_upload_limit.py`: Logo upload body cap and its route scoping.
