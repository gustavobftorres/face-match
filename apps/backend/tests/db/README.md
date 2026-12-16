# Database Integration Tests

Tenant isolation, authentication, and administration tests against a real disposable PostgreSQL with `pgvector`. They run as two roles: `TEST_DATABASE_ADMIN_URL` (migration owner, bypasses RLS) and `TEST_DATABASE_RUNTIME_URL` (non-privileged role, subject to FORCE RLS). Each test migrates the database and provisions fresh tenants with random suffixes.

- `test_tenant_foundation.py`: hostname lookup backfill, triggers and default privileges (sorted first by `conftest.py`, because it needs an unmigrated database).
- `test_tenant_context.py`: `Host` resolution and the public tenant context.
- `test_app_session.py`: Google challenge/nonce login, host-bound sessions and CSRF.
- `test_runtime_role.py`: the startup guard (`app/db/runtime_role.py`) accepts the provisioned runtime role and refuses privileged ones (owner/superuser, `BYPASSRLS`, `CREATEROLE`, dangerous role memberships), using throwaway roles and databases.
- `test_connection_pool.py`: pooled connections (`app/db/pool.py`) with `DB_POOL_MAX_SIZE=1`: context cleanup after rollback, SQL errors, open transactions and terminated backends; alternating tenants on one physical connection, best-face ranking, tolerance limits and review flags; closed-event and cross-tenant image/search requests stay `404` with a warm image cache; pool exhaustion answers `503` then recovers; concurrent requests never exceed the pool cap in `pg_stat_activity`.
- `test_tenant_admin.py`: owner/admin access, cross-tenant isolation of events, branding and logos, invitations, provisioning CLI rules, runtime-role grants the inventory of mutating HTTP routes, and durable Drive indexing. The indexing cases cover overlapping runs, concurrent claims for distinct files, duplicate claims, publication through promotion, failed-file recovery, stale lease rejection and restart with real Redis, a Celery worker and Beat.
- `conftest.py`: ordering, plus the `REQUIRE_DB_TESTS=1` guard that turns any skipped database test into a failure so CI can never pass with this suite silently skipped.

Without the two URLs the suite skips locally. To run it, create an empty database and a login role without `SUPERUSER`/`BYPASSRLS`, start Redis, then export both URLs and its `REDIS_URL` (see `.github/workflows/ci.yml`).
