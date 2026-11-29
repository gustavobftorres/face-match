# PostgreSQL foundation

Install backend requirements and run `DATABASE_URL=... python -m app.db.migrate` from `apps/backend` with a dedicated migration owner. Migrations run atomically and are tracked in `schema_migrations`. Use a fresh, empty disposable database for the complete integration suite; the backfill test runs first and the suite is not parallel-safe:

```
TEST_DATABASE_ADMIN_URL=... TEST_DATABASE_RUNTIME_URL=... python -m pytest tests/db -q
```

The admin URL must be a superuser in the disposable test database; the runtime URL must be a separate non-superuser role without BYPASSRLS. In deployment, grant the application role only the table privileges it needs, never ownership, BYPASSRLS, superuser, or membership in a privileged role. Migrations and provisioning require a separate privileged path. The application and workers should use `tenant_session(url, authorized_tenant_id)` for every tenant transaction; the helper does not authenticate users or decide authorization. Context is transaction-local and absent context denies tenant rows.

Users are global identities and are not protected by tenant RLS. Future endpoints must limit user data and enforce membership, event and participant authorization; tenant RLS alone does not provide those guarantees. Tenant provisioning requires a separately controlled privileged access path. Existing endpoints and workers do not yet use this layer.

## Public hostname context rollout

Apply migration 002 with a dedicated migration role that has BYPASSRLS (or is a superuser): its backfill reads `tenant_domains`, which has FORCE RLS, and `row_security = off` deliberately fails rather than silently omit rows. The migration owner owns the private lookup table and SECURITY DEFINER functions. Do not grant runtime role membership in that owner, ownership of these objects, or BYPASSRLS. Existing domains are copied during migration; subsequent changes are synchronized transactionally by a trigger.

After migration, an administrator must provision each existing or new runtime role explicitly, including during rollout:

```
DATABASE_URL=<migration-owner-url> python -m app.db.provision_context <runtime-role>
```

The command is authoritative for that role in schema `public` (see "Runtime role grants" below); among other things it grants execute on the narrowly scoped lookup function and leaves no privilege on the private lookup table. It only manages the role's own direct grants: ensure the role has no indirect grants via PUBLIC or role memberships and cannot create objects in trusted schemas. The endpoint accepts only a validated Host header, ignoring X-Forwarded-Host; the ingress must preserve the validated external Host. Reserved first labels are admin, api, auth and www. Unknown or suspended tenants return 404. The endpoint is public identity/branding only and does not authorize any legacy route.

## Application session and event access

Apply migration 003 and rerun `python -m app.db.provision_context <runtime-role>` with the migration-owner URL. It grants the runtime role access to global users, tenant-scoped sessions and login challenges, and RLS-protected events and memberships (see "Runtime role grants"). The runtime role must remain non-owner, non-superuser and without BYPASSRLS or privileged inherited roles. Users are global: database access to that table is not tenant isolated; application authorization remains essential.

The new, separate API uses `POST /api/v1/session/challenge` to create a one-use five-minute nonce and host-only secure challenge cookie. The client must obtain a Google ID token with that exact nonce and the configured `GOOGLE_CLIENT_ID` as audience, then send it to `POST /api/v1/session/google` from the same HTTPS origin. The server verifies Google's signature, issuer, audience and expiration and identifies the user by subject, never by email. Both challenge and session records are bound to the canonical hostname, including when one tenant has multiple domains. The eight-hour host-only session is HttpOnly, Secure and SameSite=Strict; only its hash is stored. `GET /api/v1/session` identifies the session, and `DELETE /api/v1/session` requires the `X-CSRF-Token` header matching the `__Host-fm_csrf` cookie and the same HTTPS Origin. It revokes the session server-side. Tenant comes only from Host, not the client body.

This is a backend primitive: there is no frontend login integration, central OAuth callback or cross-subdomain handoff. Google client configuration must permit the chosen login flow and HTTPS origin. Expired challenge/session cleanup, rate limits, session management UI, and policies for closed events remain to be implemented. Existing Drive OAuth, indexing, searches, admin routes and workers remain legacy and are not protected by these new sessions or event checks. Provisioning memberships and participations remains a privileged operation.

## Retired bytea event gallery

Migration 004 created the preliminary bytea gallery (`gallery_jobs`, `gallery_photos`, `gallery_searches`, `gallery_results`, capped at 30 photos per event). Its routes, worker, recovery dispatcher and upload cap were removed in favour of `event_faces` + pgvector (ADR-003). The tables remain in place until a follow-up migration drops them; no code reads or writes them and `provision_context` grants the runtime role nothing on them (or on `event_participations`).

### Docker Compose

`apps/backend/docker-compose.yml` starts Redis, the API, and a Celery worker. Set `DATABASE_URL` to the provisioned runtime role in an untracked `apps/backend/.env` or the shell before `docker compose up`. The URL must be reachable from inside containers; for a host database on Docker Desktop, `localhost` inside a container is not the host (use an appropriate host address such as `host.docker.internal`). Apply migrations and provision the runtime role before starting; keep the migration owner URL out of the running containers.

## Tenant administration, provisioning and owner binding

**Deploy order:** apply migration 005, then rerun `python -m app.db.provision_context <runtime-role>`, then deploy the new code. Login calls `claim_tenant_invitations`, so code deployed before the migration and grants makes login fail with 500. The migration role must bypass FORCE RLS (it backfills `events.updated_at` from `created_at`). provision_context is authoritative (see "Runtime role grants"): `tenant_id`, `logo_url` and `created_at` are not updatable, and the runtime role has no privileges on `tenant_invitations` or `tenant_domains` and no writes on `tenants` or `tenant_memberships`. DELETE on `events` is granted for `DELETE /api/v1/admin/events/{id}`; FORCE RLS confines it to the session tenant and `event_faces` rows go with it by `ON DELETE CASCADE`.

Tenants are created only by an operator, never over HTTP, with the migration-owner URL (superuser or BYPASSRLS):

```
DATABASE_URL=<migration-owner-url> python -m app.db.provision_tenant --name "Aurora" --slug aurora --hostname aurora.example.com --owner-email owner@example.com
```

It validates name, slug (3-40 chars, reserved names such as admin/api/auth/www rejected), hostname (lowercase DNS name, non-reserved first label) and email, then creates the tenant, hostname and default branding and refreshes a pending owner invitation. Re-running is idempotent; a hostname owned by another tenant is refused. Owner binding: the owner has not logged in, so the invitation stores a normalized email and expires (default 7 days). At login on that tenant's hostname the SECURITY DEFINER function `claim_tenant_invitations` (which raises unless its tenant argument equals the transaction's tenant context) creates the owner membership, or upgrades an existing admin to owner, only if the user's stored email matches. This function is the only membership write the runtime role can cause. `users.email` is stored only when Google reports `email_verified`, so an unverified or spoofed email claims nothing; an invitation is single-use and tenant-scoped. Re-run the command to issue a new invitation. Ownership binds to whoever controls the invited Google account with a verified email, on any domain, so the operator must confirm the address out of band. An existing slug is never assumed to be the same tenant: re-running with the same hostname and owner is idempotent (`created: false`), but a run without the flag only verifies (the hostname is bound and the email is a current owner or has a live, unclaimed, unexpired, unrevoked invitation) and changes nothing. Adding a hostname or a different owner, or reviving an expired, revoked or claimed invitation, requires `--existing-tenant-id <uuid>`, which also revokes (`revoked_at`) other unclaimed invitations; suspended tenants are refused.

Admin API (`app/api/tenant_admin.py`) runs as the runtime role in `tenant_session`, tenant from Host via the session, owner/admin membership required (403 otherwise, 401 anonymous); mutations require same Origin and `X-CSRF-Token`. Branding stores a predefined palette key plus resolved colors and a re-encoded PNG logo in `tenant_branding` (bytea under RLS); each change bumps `theme_version`. The public logo URL is `/api/v1/tenant/logo/<token>.png` with an opaque tenant+version token; only the exact current token is served (immutable cache, ETag/304), anything else is 404 `no-store`. Logos are shrunk or quantized to fit 500 kB, else rejected with 422.

## Migration 006 — Client Hub, Hybrid Password Auth & `pgvector` Event Faces

Apply migration `006_client_hub_and_pgvector_events.sql` and rerun `python -m app.db.provision_context <runtime-role>` with the migration owner URL:
- Makes `users.google_subject` nullable, adds `users.password_hash` (`scrypt`) and unique case-insensitive index `idx_users_email_lower` so clients can authenticate with either email/password or Google Sign-In.
- Adds `theme_key` (`siqui`, `anyclub`, `apogee`, `custom`), `tagline`, and `instagram_url` to `tenant_branding`.
- Extends `events` with Google Drive metadata (`drive_folder_id`, `drive_access_token`, `photo_count`, `faces_count`, `index_status`, `indexed_at`) and adds RLS-protected `public.event_faces` (`vector(128)` + `lakebase_ann` index when available).
- Exposes `SECURITY DEFINER` function `public.list_public_hub_clients()` (granted only to the runtime role) so the root Business Hub can list active clients and their published events without granting cross-tenant table access.
- `provision_tenant.py` supports `--theme-key`, `--tagline`, `--instagram-url`, and `--owner-password` to bootstrap email/password + Google owner access out-of-band.

## Runtime role startup check

`runtime_role.py` exposes `assert_safe_runtime_role(database_url)`, which opens a read-only connection (`connect_timeout=10` unless the URL already sets `connect_timeout`) and raises `UnsafeRuntimeRoleError` naming every failed condition when `current_user`:

- has `SUPERUSER` or `BYPASSRLS`;
- has `CREATEROLE` (before PostgreSQL 16 it can grant itself membership in the non-superuser owner role and `SET ROLE` to it);
- is a member (`pg_has_role(..., 'MEMBER')`: direct, inherited, or `NOINHERIT`) of any role with `SUPERUSER` or `BYPASSRLS` (for example a managed provider's console role group);
- is a member of any of the predefined roles `pg_read_all_data`, `pg_write_all_data`, `pg_execute_server_program`, `pg_write_server_files`, `pg_read_server_files` (looked up by name, so missing ones are ignored), which bypass the column-scoped grants of `provision_context`;
- is, or is a member of, the owner of the current database (`pg_database.datdba`);
- is, or is a member of, the owner of schema `public` (`pg_namespace.nspowner`; on PostgreSQL 15+ that is `pg_database_owner`, so the database owner owns it and could drop tenant tables);
- owns, or is a member of the owner of, any table in schema `public` (an owner can disable or alter RLS regardless of `FORCE ROW LEVEL SECURITY`).

An empty URL raises with the same runbook hint. The API lifespan (`app/main.py`) and the Celery `worker_init` signal (`app/core/celery_app.py`) call it, so neither starts with the owner URL. Create the runtime login role with SQL as the owner (`CREATE ROLE app_runtime LOGIN PASSWORD '<strong>' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;`), run `provision_context`, and put only that role in `DATABASE_URL` (see AGENTS.md section 3). `tests/db/test_runtime_role.py` covers the provisioned role (accepted), the owner/superuser, a `BYPASSRLS` role, a member of a `BYPASSRLS` role, a `CREATEROLE` role, members of predefined data roles, a database owner, a member of the schema `public` owner, a table owner and a member of a table owner (all refused, using throwaway roles and databases), the connect timeout, and the API lifespan.

## Runtime role grants

`python -m app.db.provision_context <runtime-role>` (run with the migration-owner URL) is authoritative and idempotent. In one transaction it first revokes everything the role directly holds in schema `public` (all tables and their column privileges, all sequences, all routines, and the schema itself), then grants exactly what the application code uses:

| Object | Privileges |
|---|---|
| schema `public` | USAGE (no CREATE) |
| `tenants`, `tenant_memberships` | SELECT |
| `tenant_branding` | SELECT; INSERT (tenant_id, palette, colors, logo_png, tagline, instagram_url); UPDATE (palette, colors, logo_png, theme_version, tagline, instagram_url) |
| `events` | SELECT, DELETE; INSERT (id, tenant_id, name, slug, description); UPDATE (name, slug, description, status, updated_at, drive_folder_id, drive_access_token, photo_count, faces_count, index_status, indexed_at) |
| `event_faces` | SELECT, DELETE; INSERT (id, tenant_id, event_id, file_id, file_name, download_url, thumbnail_url, encoding) |
| `users` | SELECT; INSERT (id, google_subject, email, display_name); UPDATE (google_subject, email, display_name) |
| `login_challenges` | SELECT, DELETE; INSERT (tenant_id, hostname, nonce_hash, expires_at) |
| `app_sessions` | SELECT; INSERT (token_hash, tenant_id, hostname, user_id, csrf_hash, expires_at); UPDATE (revoked_at) |
| functions | EXECUTE on `current_tenant_id()` (RLS policies), `lookup_tenant_hostname(text)`, `claim_tenant_invitations(uuid, uuid)`, `list_public_hub_clients()` |

Nothing else is granted: no TRUNCATE (it bypasses RLS), no privileges on `tenant_domains`, `tenant_invitations`, `tenant_hostname_lookup`, `event_participations`, `gallery_*` or `schema_migrations`, and no EXECUTE on `gallery_pending_jobs()` or `sync_tenant_hostname_lookup()`. `users.password_hash` is written only by `provision_tenant` (owner URL); the runtime role only reads it. Extension routines in `public` (pgvector) stay usable through their default PUBLIC grants. Any new table, column write or function used by runtime code must be added here and in `provision_context.py`, then provisioning rerun.
