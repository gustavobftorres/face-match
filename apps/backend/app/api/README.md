# API Module

## Responsibilities
This module exposes HTTP endpoints for the Face Match Business Hub, tenant-scoped public event face search, hybrid client sessions, and authenticated client administration.

## Database access
Every handler borrows connections from the per-process pool (`app/db/pool.py`): `pooled_connection` for `Host` lookup and the Hub listing, `tenant_session` for tenant work. Sync `def` routes and dependencies run in FastAPI's threadpool; `async def` routes (`search_public_event_faces`, `get_public_event_image`, `index_event_drive`) never touch the database on the event loop and call it through `run_in_threadpool`. Pool exhaustion surfaces as `503` (`app/main.py`).

## Files
- `hub.py`:
  - `GET /api/v1/hub/clients` (root `HUB_HOSTS` only): Lists active clients with dynamic subdomain links, visual theme metadata, and published event summaries.
- `tenant_context.py`:
  - `GET /api/v1/tenant/context` (tenant subdomain `Host` only): Resolves active client name, slug, `theme_key`, `tagline`, `instagram_url`, `hub_url`, and branding.
- `public_events.py` (zero login required; tenant resolved from `Host`; strictly `status = 'published'`):
  - `GET /api/v1/public/events`: Lists published events for the client.
  - `GET /api/v1/public/events/{slug_or_id}`: Returns one published event by slug or UUID.
  - `POST /api/v1/public/events/{event_id}/search`: Requires a single detected face (otherwise HTTP 400). Returns ranked `matches` with a `needs_review` flag for lower similarity. Runs `pgvector` facial search against `event_faces` under tenant RLS. When prewarming is enabled, it offers up to 24 primary thumbnails to the API process’s bounded queue after sending the response.
  - `GET /api/v1/public/events/{event_id}/images/{file_id}`: Verifies file ownership in the published event and serves cached `thumb`/`preview` JPEGs or streams full Drive images.
- `app_session.py`:
  - `POST /api/v1/session/challenge` & `POST /api/v1/session/google`: Host-bound Google Identity Sign-In with nonce verification and invitation claim. A verified email is linked to at most one user: an unknown Google account whose verified email already belongs to another Google-linked user is rejected with `409`; an email already held by a password-only user is linked to that user; an existing user whose new verified email belongs to someone else keeps their stored email.
  - `POST /api/v1/session/password`: Host-bound Email & Password (`scrypt`) sign-in for authorized `owner`/`admin` members.
  - `GET /api/v1/session` & `DELETE /api/v1/session`: Session inspection and CSRF-protected logout.
  - `require_csrf(request, auth)`: Shared `Origin` + `X-CSRF-Token` check used by every authenticated mutation.
- `tenant_admin.py` (authenticated `owner`/`admin` session + `Origin` + `X-CSRF-Token`):
  - `GET /api/v1/admin/access`, `GET/POST /api/v1/admin/events`, `GET/PATCH/DELETE /api/v1/admin/events/{id}`, `POST /api/v1/admin/events/{id}/publish|unpublish|close`.
  - `POST /api/v1/admin/events/{id}/drive`: Persists a run and deduplicated file inventory for a public or OAuth Google Drive folder. The response includes the event, `total_files`, and an admin-only `event.drive_index_run` summary with `id`, `folder_id`, `state`, `listed`, `with_face`, `no_face`, `failed` and `remaining`. Admin event reads return the same summary. Event-level counts and Drive metadata describe the served gallery.
  - `GET /api/v1/admin/events/{id}/drive/{run_id}/failures`: Lists file IDs, names and safe error codes for the current run.
  - `POST /api/v1/admin/events/{id}/drive/{run_id}/retry`: Requeues the failed files of the current failed run, accepting an optional fresh `access_token`. Returns `409` if the run is superseded or unavailable for retry.
  - `GET/PUT /api/v1/admin/branding`, `PUT/DELETE /api/v1/admin/branding/logo`. `PUT` accepts either a preset `palette` key or a full custom `colors` object (`primary`, `secondary`, `accent`, `background`, `surface`, `text` as `#rrggbb`, text contrast ≥ 4.5:1 against `background` and `surface`), never both; custom colors are stored with `palette = custom`.
  - `GET /api/v1/admin/branding/palette-suggestion`: Returns a readable palette derived from the tenant's stored logo (`404` without a logo).
  - `GET /api/v1/tenant/logo/{token}.png`: Public immutable logo endpoint scoped by `Host`.
- `auth.py`:
  - `GET /api/v1/auth/google/url` & `POST /api/v1/auth/google/callback`: Optional Google Drive OAuth helper for indexing private Drive folders from the client control panel.
- `upload_limit.py`:
  - `LogoUploadLimit`: ASGI middleware capping `PUT /api/v1/admin/branding/logo` bodies at 1 MiB (+ multipart overhead) before Starlette buffers them.
