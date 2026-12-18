# Database Migrations

Ordered, forward-only SQL migrations applied by `python -m app.db.migrate` with the migration-owner role. `schema_migrations` records each applied file by name, so an applied file is never re-run; changes ship as a new numbered file instead of edits to an applied one.

| File | Responsibility |
|---|---|
| `001_tenant_foundation.sql` | `users`, `tenants`, `tenant_domains`, `tenant_branding`, `tenant_memberships`, `events`, `event_participations`, `current_tenant_id()` and the `tenant_isolation` FORCE RLS policies. |
| `002_tenant_hostname_lookup.sql` | `tenant_hostname_lookup` table kept in sync by triggers and the `SECURITY DEFINER` `lookup_tenant_hostname(text)` used to resolve `Host` before a tenant session exists. Its backfill needs a role that bypasses FORCE RLS. |
| `003_app_sessions.sql` | Host-bound `login_challenges` and `app_sessions` (hashed tokens and CSRF) under tenant RLS. |
| `004_event_gallery.sql` | Legacy `gallery_*` tables (retired routes, kept for data history) under tenant RLS. |
| `005_tenant_admin.sql` | Event `description`/`updated_at` (backfilled from `created_at`), branding `palette` and bounded `logo_png`, `tenant_invitations` and `claim_tenant_invitations(uuid, uuid)` for verified-email owner invites. |
| `006_client_hub_and_pgvector_events.sql` | `pgvector` (or `lakebase_vector`) extension, password auth columns and `idx_users_email_lower`, branding `theme_key`/`tagline`/`instagram_url`, Drive/indexing columns on `events`, `event_faces vector(128)` and `list_public_hub_clients()`. |
| `007_drive_index_runs.sql` | FORCE RLS import runs, file inventory and staged vectors, plus bounded work discovery through `list_drive_index_work()`. Existing live vectors remain in `event_faces`. |
| `008_local_platform_evolution.sql` | Hub `category`/`listed_on_hub`, event dual delivery (`free`/`paid`), progressive bundles, LGPD retention & analytics, FORCE RLS `event_photos`, `photo_removal_requests`, `orders`, `order_items`, `download_grants`, plus `register_self_service_tenant(...)` and `list_expired_events()`. |

CI (`scripts/ci/check_migrations.py`) applies every file to an empty database twice, runs `provision_context` twice, and fails if a tenant table reachable by the runtime role lacks FORCE ROW LEVEL SECURITY.
