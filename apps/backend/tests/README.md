# Backend Tests

## Purpose
Automated test suite verifying tenant event Drive indexing, public event image delivery, thumbnail caching, tenant isolation (RLS), and the offline evaluation pipeline.

## Structure
- `evaluation/`: Tests for offline evaluation metrics and benchmark evaluation pipelines.
- `test_event_drive_indexing.py`: Mocked tests for Drive folder parsing, the authenticated `POST /admin/events/{id}/drive` queueing flow, and the `events.index_drive_file` worker (counter dedup, retries).
- `test_image_cache.py`: Thumbnail generation plus `GET /public/events/{id}/images/{file_id}` caching, streaming, and download headers.
- `test_hub_and_public_events.py`: Hub listing, client auth gating, unowned-file rejection, and 404 assertions for retired anonymous legacy routes.
- `db/test_tenant_admin.py`: PostgreSQL tests for organizer admin API isolation between two tenants, roles, CSRF, RLS at the database layer (cross-tenant writes affect 0 rows, TRUNCATE denied), the exact authoritative runtime grant set from `provision_context`, invitations and the provisioning CLI.
- `db/test_runtime_role.py`: Startup runtime-role check: provisioned role accepted; owner/superuser, `BYPASSRLS`, `CREATEROLE`, member of a `BYPASSRLS` role, member of `pg_read_all_data`/`pg_write_all_data`/`pg_read_server_files`, database owner, member of the schema `public` owner, table owner and member of a table owner refused (throwaway roles and databases, dropped afterwards); API lifespan refusal; empty-URL message, connect-timeout default and Celery `worker_init` exit (these three run without a database).
- `test_branding.py`: palette contrast and logo processing unit tests.
- `test_brand_palette.py`: custom color validation and logo-derived palette suggestion tests.
- `test_upload_limit.py`: Logo upload body cap and its route scoping.
