# API Module

## Responsibilities
This module exposes HTTP endpoints for the Euaki Business Hub, tenant-scoped public event face search, hybrid client sessions, and authenticated client administration.

## Database access
Every handler borrows connections from the per-process pool (`app/db/pool.py`): `pooled_connection` for `Host` lookup and the Hub listing, `tenant_session` for tenant work. Sync `def` routes and dependencies run in FastAPI's threadpool; `async def` routes (`search_public_event_faces`, `get_public_event_image`, `index_event_drive`) never touch the database on the event loop and call it through `run_in_threadpool`. Pool exhaustion surfaces as `503` (`app/main.py`).

## Files
- `hub.py`:
  - `GET /api/v1/hub/clients` (root `HUB_HOSTS` only): Lists active Hub-visible clients with optional `?category=` filter, dynamic subdomain links, visual theme metadata, and published event summaries.
  - `POST /api/v1/hub/signup` (root `HUB_HOSTS` only): Self-service client registration via `public.register_self_service_tenant(...)`, returning the newly bound subdomain and `/painel` URL.
- `tenant_context.py`:
  - `GET /api/v1/tenant/context` (tenant subdomain `Host` only): Resolves active client name, slug, `theme_key`, `category`, `listed_on_hub`, `tagline`, `instagram_url`, `hub_url`, and branding.
- `public_events.py` (zero login required; tenant resolved from `Host`; strictly `status = 'published'`):
  - `GET /api/v1/public/events`: Lists published events for the client including delivery mode, pricing, bundles, and retention metadata.
  - `GET /api/v1/public/events/{slug_or_id}`: Returns one published event by slug or UUID.
  - `POST /api/v1/public/events/{event_id}/search`: Accepts 1–3 selfies (`target_face` or `target_faces`) with required LGPD `consent_accepted`, requires one detected face per selfie (otherwise HTTP 400), matches by minimum Euclidean distance across all submitted embeddings under tenant RLS, increments aggregate event search counters, and prewarms up to 24 primary thumbnails.
  - `POST /api/v1/public/events/{event_id}/removal-requests`: Records a public LGPD Art. 18 photo removal request for an image belonging to the published event.
  - `GET /api/v1/public/events/{event_id}/images/{file_id}`: Verifies file ownership in the published event, serves storage-backed or Drive-backed `thumb`/`preview` (watermarked when paid or `watermark_enabled`), and gates `size=full` on paid events with `402` unless a valid `?grant=` download grant is supplied.
- `public_orders.py` (zero login required; tenant resolved from `Host`; published paid events):
  - `POST /api/v1/public/events/{event_id}/orders`: Calculates progressive bundle pricing + platform fee and creates a pending Pix order via `PaymentGateway`.
  - `GET /api/v1/public/events/{event_id}/orders/{order_id}`: Reads order summary and status.
  - `POST /api/v1/public/events/{event_id}/orders/{order_id}/confirm-mock`: Local development mock confirmation (`PAYMENT_GATEWAY_MODE=mock`) that marks the order paid and issues per-photo `download_grants`.
- `app_session.py`:
  - `POST /api/v1/session/challenge` & `POST /api/v1/session/google`: Host-bound Google Identity Sign-In with nonce verification and invitation claim. A verified email is linked to at most one user: an unknown Google account whose verified email already belongs to another Google-linked user is rejected with `409`; an email already held by a password-only user is linked to that user; an existing user whose new verified email belongs to someone else keeps their stored email.
  - `POST /api/v1/session/password`: Host-bound Email & Password (`scrypt`) sign-in for authorized `owner`/`admin` members.
  - `GET /api/v1/session` & `DELETE /api/v1/session`: Session inspection and CSRF-protected logout.
  - `require_csrf(request, auth)`: Shared `Origin` + `X-CSRF-Token` check used by every authenticated mutation.
- `tenant_admin.py` (authenticated `owner`/`admin` session + `Origin` + `X-CSRF-Token`):
  - `GET /api/v1/admin/access`, `GET/POST /api/v1/admin/events`, `GET/PATCH/DELETE /api/v1/admin/events/{id}`, `POST /api/v1/admin/events/{id}/publish|unpublish|close`. Event payloads include delivery mode, watermark toggle, pricing, bundles, LGPD retention, aggregate analytics (`search_count`, `zero_result_count`, `download_count`), paid orders revenue, and pending removal count.
  - `POST/GET /api/v1/admin/events/{id}/photos` & `DELETE /api/v1/admin/events/{id}/photos/{file_id}`: Direct multi-photo upload into `StorageBackend` with immediate face indexing and watermarked thumbnail/preview generation, plus indexed photo listing and deletion.
  - `GET /api/v1/admin/events/{id}/removal-requests` & `POST .../removal-requests/{rid}/resolve`: Admin review and resolution (`remove_photo` or `dismiss`) of LGPD removal requests.
  - `GET /api/v1/admin/events/{id}/orders`: Lists orders for paid events.
  - `POST /api/v1/admin/events/{id}/drive`: Persists a run and deduplicated file inventory for a public or OAuth Google Drive folder. The response includes the event, `total_files`, and an admin-only `event.drive_index_run` summary with `id`, `folder_id`, `state`, `listed`, `with_face`, `no_face`, `failed` and `remaining`. Admin event reads return the same summary. Event-level counts and Drive metadata describe the served gallery.
  - `GET /api/v1/admin/events/{id}/drive/{run_id}/failures`: Lists file IDs, names and safe error codes for the current run.
  - `POST /api/v1/admin/events/{id}/drive/{run_id}/retry`: Requeues the failed files of the current failed run, accepting an optional fresh `access_token`. Returns `409` if the run is superseded or unavailable for retry.
  - `GET/PUT /api/v1/admin/branding`, `PUT/DELETE /api/v1/admin/branding/logo`. `PUT` accepts preset `palette` or custom `colors` (`primary`, `secondary`, `accent`, `background`, `surface`, `text` as `#rrggbb`, text contrast ≥ 4.5:1), plus `tagline`, `instagram_url`, `category`, and `listed_on_hub`.
  - `GET /api/v1/admin/branding/palette-suggestion`: Returns a readable palette derived from the tenant's stored logo (`404` without a logo).
  - `GET /api/v1/tenant/logo/{token}.png`: Public immutable logo endpoint scoped by `Host`.
- `auth.py`:
  - `GET /api/v1/auth/google/url` & `POST /api/v1/auth/google/callback`: Optional Google Drive OAuth helper for indexing private Drive folders from the client control panel.
- `origin_gate.py`:
  - `OriginGate`: outermost ASGI middleware. When `ORIGIN_VERIFY_SECRETS` is set it answers `403` to any request whose single `X-Origin-Verify` header does not match one of the configured secrets (constant-time comparison), before routing and tenant resolution. For accepted requests it removes the header and sets the request scheme to `https` (`wss` for WebSockets), because only CloudFront holds the secret and it redirects every HTTP viewer to HTTPS; generated Hub and client URLs are therefore `https`. With no secrets configured it passes everything through unchanged. It never reads `X-Forwarded-Proto`, `X-Forwarded-Host` or `X-Forwarded-For` (ADR-001, ADR-015).
- `upload_limit.py`:
  - `LogoUploadLimit`: ASGI middleware capping `PUT /api/v1/admin/branding/logo` bodies at 1 MiB (+ multipart overhead) before Starlette buffers them.
