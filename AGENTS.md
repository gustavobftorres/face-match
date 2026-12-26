# Euaki — Business Rules, Architecture & Agent Governance

This document is the authoritative record of business rules, architectural decisions, client identities, and engineering conventions for **Euaki**. Every contributor and AI agent MUST read this file before altering product behavior, routes, schemas, or authentication, and MUST update this file whenever a new business or architectural decision is introduced.

---

## 1. Product Domain & Business Rules

### 1.1 Hierarchy
- **Business Hub (Euaki):** Root domain (`HUB_HOSTS`) acting as the navigation directory for active clients and their published events.
- **Client (Tenant):** An organization/brand (`tenants`) with its own subdomain(s), visual identity (`tenant_branding`), authorized administrators (`tenant_memberships`), and **N events**.
- **Event:** Belongs strictly to one Client (`events.tenant_id`), has lifecycle states (`draft`, `published`, `closed`), links to a Google Drive folder, and owns indexed facial vectors (`event_faces`).

### 1.2 Access Control Matrix
| Action | End User (Anonymous) | Authenticated Client (`owner`/`admin` of Host tenant) | Operator CLI (Owner DB Role) |
|---|---|---|---|
| Browse landing (`/`) and Business Hub (`/app` on root domain) | Allowed | Allowed | Allowed |
| Browse Client Hub (`/` and `/eventos/:eventSlug` on client subdomain) | Allowed (`published` events only) | Allowed | Allowed |
| Upload selfie & search matched photos in a published event | **Allowed — zero login required** | Allowed | Allowed |
| View/download matched photos from a published event | Allowed (scoped to files belonging to that published event) | Allowed | Allowed |
| Create, edit, publish, unpublish, close, or delete events | **Denied (401/403)** | **Allowed (tenant-scoped)** | Allowed |
| Attach/index Google Drive folders into events | **Denied (401/403)** | **Allowed (tenant-scoped)** | Allowed |
| Manage client branding (logo, preset or custom page colors, logo-based palette suggestion, tagline, Instagram) | **Denied (401/403)** | **Allowed (tenant-scoped)** | Allowed |
| Provision new Clients (Tenants) or bind new hostnames | Denied (no public HTTP route) | Denied | **Allowed (`provision_tenant`)** |

**Non-negotiable Rules:**
1. End users MUST NEVER be required to log in to view published events or search their photos by selfie.
2. Creating events or indexing Google Drive folders MUST ALWAYS require an authenticated Client account (`owner` or `admin` membership in the tenant resolved from `Host`). The pre-tenant anonymous pipeline (`/api/v1/folders*`, `/api/v1/scan*`, `/api/v1/drive/image/*`) has been removed and MUST NOT be reintroduced; those paths return `404`.
3. A Client MUST NEVER read, modify, or index events, faces, or branding belonging to another Client.
4. Draft and closed events MUST NEVER be exposed on public endpoints (`GET /api/v1/hub/clients`, `GET /api/v1/public/events`, search, or image delivery).
5. Event photos MUST be served only through `GET /api/v1/public/events/{event_id}/images/{file_id}`, which verifies the file belongs to a published event of the `Host` tenant before reading the image cache or Google Drive. No route may serve cached images by `file_id` alone.

6. A Drive reindex leaves the current gallery searchable until the still-current import succeeds for every listed file. A valid no-face result counts as success. A failed replacement leaves the current gallery available and identifies the files the organizer can retry. Import completion never changes an event's publication state.

---

## 2. Architectural Decision Records (ADRs)

### ADR-001: Subdomain-Based Multi-Tenancy with Root Business Hub
- **Decision:** Resolve clients exclusively via the HTTP `Host` header (`siqui.<base>`, `anyclub.<base>`, `apogee.<base>`), ignoring proxy-spoofable headers like `X-Forwarded-Host`. Root hosts configured in `HUB_HOSTS` (e.g., `localhost`, `127.0.0.1`, `facematch.com`, `www.facematch.com`) serve the Euaki Business Hub.
- **Dynamic URLs:** Hub links to client subdomains are derived dynamically from the incoming request scheme/host/port or configured `APP_BASE_DOMAIN` — never hardcoded in source code.
- **Local Development:** `*.localhost` resolves natively to `127.0.0.1` (RFC 6761), enabling `http://localhost:3000` (landing) and `http://localhost:3000/app` (Hub) alongside `http://siqui.localhost:3000`, `http://anyclub.localhost:3000`, and `http://apogee.localhost:3000` without editing `/etc/hosts`.

### ADR-002: PostgreSQL `FORCE ROW LEVEL SECURITY` + Non-Privileged Runtime Role
- **Decision:** Every tenant-owned table (`tenants`, `tenant_domains`, `tenant_branding`, `tenant_memberships`, `tenant_invitations`, `login_challenges`, `app_sessions`, `events`, `event_participations`, `event_faces`, `drive_index_runs`, `drive_index_files`, `drive_index_faces`, and the retired `gallery_*` tables) enforces `FORCE ROW LEVEL SECURITY` keyed on transaction-local `app.tenant_id` (`tenant_session(url, tenant_id)`).
- **Least Privilege:** Application runtime connections MUST use a dedicated role without `SUPERUSER` or `BYPASSRLS` (`app_runtime`), provisioned exclusively via `python -m app.db.provision_context <runtime-role>`, which is authoritative: it revokes every direct privilege the role holds in schema `public` (tables, columns, sequences, routines, schema) and re-grants only the column-scoped privileges the application code uses (never TRUNCATE; none on `tenant_domains`, `tenant_invitations`, `event_participations` or `gallery_*`; the full list lives in `apps/backend/app/db/README.md`). Cross-tenant public discovery on the root Hub runs solely through the narrowly scoped `SECURITY DEFINER` function `public.list_public_hub_clients()`.
- **Pooled Runtime Connections:** API and worker code borrow runtime connections from a capped per-process `psycopg_pool` pool (`app/db/pool.py`, `DB_POOL_MAX_SIZE` default 10, `DB_POOL_TIMEOUT` seconds, exhaustion answered with `503`), never `psycopg.connect` per request; forked processes build their own pool. Tenant context is set only transaction-locally (`set_config('app.tenant_id', ..., true)` inside `tenant_session`) and the transaction is committed or rolled back before the connection returns to the pool, so a pooled connection never carries one tenant's context to the next borrower. `async def` routes reach the database only through `run_in_threadpool`. Out-of-band CLIs (migrate, provisioning, seeding) and the startup role check keep direct connections.
- **Startup Enforcement:** The API (FastAPI lifespan in `app/main.py`) and the Celery worker (`worker_init` signal in `app/core/celery_app.py`) call `assert_safe_runtime_role(settings.DATABASE_URL)` (`app/db/runtime_role.py`) and refuse to start when `DATABASE_URL` is empty, unreachable (10 s `connect_timeout` unless the URL sets one), or connects as a role that: has `SUPERUSER`, `BYPASSRLS` or `CREATEROLE`; is a member (direct, inherited or `NOINHERIT`, via `pg_has_role(..., 'MEMBER')`) of any `SUPERUSER`/`BYPASSRLS` role or of the predefined roles `pg_read_all_data`, `pg_write_all_data`, `pg_execute_server_program`, `pg_write_server_files`, `pg_read_server_files`; or is (or is a member of) the owner of the current database, of schema `public` (owned by `pg_database_owner` on PostgreSQL 15+, i.e. the database owner), or of any table in schema `public`. There is no override flag; the migration owner URL belongs only in `DATABASE_ADMIN_URL` / out-of-band CLI commands.

### ADR-003: `pgvector` Event Face Storage (`event_faces`) + Drive Image Proxy Cache
- **Decision:** Replace `bytea`-in-Postgres gallery storage (`gallery_photos`, previously capped at 30 photos) for production event galleries with `public.event_faces` storing 128-D `vector(128)` embeddings under tenant RLS with `pgvector` / `lakebase_ann` indexing, paired with disk-cached `thumb`/`preview` variants and streamed `full` downloads from Google Drive (`GET /api/v1/public/events/{event_id}/images/{file_id}`).
- **Status:** The bytea gallery routes, worker, recovery dispatcher and participant-only `GET /api/v1/events/{id}` were removed; `gallery_*` tables remain only until a follow-up migration drops them. `event_faces` is the single face index.
- **Rationale:** Real events contain 700+ photos (e.g., Siqui's `16.10.2026 - siqui` has 792 photos / 2,346 faces). Storing raw JPEGs in PostgreSQL `bytea` exhausts Neon storage quotas and slows search; `pgvector` delivers sub-second similarity matching while verifying file-to-event ownership under RLS before serving any image.

### ADR-004: Hybrid Client Authentication (Email/Password + Google Sign-In)
- **Decision:** The Client Control Panel (`/painel`) supports both:
  1. **Email & Password** (`POST /api/v1/session/password`) using stdlib `scrypt` salted hashes (`password_service.py`) verified against `users.password_hash` and `tenant_memberships`.
  2. **Google Identity Sign-In** (`POST /api/v1/session/challenge` + `POST /api/v1/session/google`) verifying nonce, audience, signature, and verified email invitations (`claim_tenant_invitations`).
- **Session Security:** Both methods mint the same host-bound `app_sessions` record (SHA-256 hashed token stored server-side) with `HttpOnly` session cookie + CSRF token cookie (`X-CSRF-Token` required on all mutations) + strict `Origin` header validation.
  - Production MUST keep `SESSION_COOKIE_SECURE=true` (uses `__Host-` cookie prefixes and enforces HTTPS `Origin`).
  - Local HTTP `*.localhost` development may set `SESSION_COOKIE_SECURE=false` in untracked `.env.local` (uses `fm_session`/`fm_csrf` while preserving `HttpOnly`, CSRF, and exact `Host` `Origin` checks).
- **Drive Access:** Public Google Drive folders are indexed directly from their folder URL/ID without requiring OAuth. Optional Google Drive OAuth connection in the panel allows indexing private Drive folders.

### ADR-005: Distinct Visual Identity System & Seamless Cross-Subdomain Transitions
- **Euaki Business Hub (`/app` on root domain):** Neutral gallery/platform visual identity completely distinct from Siqui (`#F7F8FA` canvas, `#FFFFFF` cards, `#0F1115` graphite ink, `#5C6470` slate secondary text, `#F5C518` / `#E5B40E` golden flash accent echoing the Euaki `e` monogram mark, subtle optical dot-grid hero with search, unified persistent sticky header shared with `/` without signup CTA and with direct return to `/`, sticky category/suggestions sidebar, featured album cards, and brand cards).
- **Client 1 — Siqui (`slug: siqui`, `theme_key: siqui`, `@_siqui`):** Preserves the groovy retro warm identity (`#FCF9F2`, `#211E1D`, `#E6511A`, `#F7B519`, `#BA78D3`, `#6D238E`, `#F383AA`, `#82C5B6`, `DaisyMark`, `SquiggleUnderline`, `AntigravityParticles`, `WaveHorizon`) and displays Siqui's authentic flower badge logo (`public/clients/siqui.png` + `tenant_branding.logo_png`). Initial published album: `16.10.2026 - siqui` (792 photos / 2,346 faces).
- **Client 2 — AnyClub (`slug: anyclub`, `theme_key: anyclub`, `@anyclubfl`):** Sunlit coastal run-club identity (`#FAF6F0` warm paper, `#1C1917` charcoal ink, `#C61F61` hibiscus pink primary, `#FF6F4A` coral, `#F5B700` sun gold) featuring AnyClub's authentic circular logo (`public/clients/anyclub.png` + `tenant_branding.logo_png`).
- **Client 3 — Apogee (`slug: apogee`, `theme_key: apogee`, `@apogeefln`):** Minimalist high-contrast tech-editorial identity (`#F5F2EB` stone canvas, `#0B1020` midnight navy ink, `#0057FF` / `#0047D1` electric cobalt blue, monospace metadata) featuring Apogee's authentic asymmetric starburst logo (`public/clients/apogee.png` + `tenant_branding.logo_png`).
- **Cross-Subdomain Transitions:** Pre-paint `<head>` background sync by subdomain (`index.html`), synchronous initial theme inference (`inferClientSlugFromHost`), CSS `@view-transition { navigation: auto; }`, origin preconnect on hover (`prefetchOrigin`), and a canvas-tinted transition veil (`DomainTransitionOverlay` + `navigateWithTransition`) eliminate white flashes and theme snaps between Hub and Client subdomains.

### ADR-006: Continuous Integration & Versioned Pre-Push Quality Gate
- **Decision:** Every pull request and every push to `main` or `dev` must pass the same checks, defined once in `scripts/ci/` and run by both GitHub Actions and a local pre-push hook. A ruleset on `main` must require a pull request with one approval and approval of the last push, the `CI Pipeline` check from GitHub Actions, and block force pushes and deletion, with bypass only for the repository admin role through a pull request. The ruleset is active (its definition is in `infra/deploy/README.md`); it is a prerequisite for continuous deployment (ADR-015), and the deploy workflow refuses to run without it.
- **Branch flow:** `dev` is the integration branch and `main` is production. Work lands through pull requests into `dev`; a release is a pull request from `dev` into `main`, merged with a merge commit so the two branches keep one history, and only that merge deploys (ADR-015). The `dev` ruleset requires a pull request and the `CI Pipeline` check with no approval, and blocks force pushes and deletion. Merged head branches are deleted automatically, and Dependabot opens its pull requests against `dev`.
- **GitHub Actions (`.github/workflows/ci.yml`):** `dorny/paths-filter` skips frontend or backend jobs a PR does not touch (pushes to `main` and `dev` run everything); outdated PR runs are cancelled.
  1. `Governance (comments & READMEs)`: zero comments/docstrings in `.py`, `.sql`, `.css` (`check_no_comments.py`, tokenizer-based) and `.ts`, `.tsx`, `.mjs` (`check-no-comments.mjs`, TypeScript parser; `/// <reference>` directives allowed), zero full-line comments in `.tf`, `.hcl`, `.sh`, `.yml`, `.yaml`, plus a `README.md` in every source directory of `apps/`, `scripts/` and `infra/` (`check_readmes.py`).
  2. `Frontend (lint, types, tests, build)`: ESLint flat config (`typescript-eslint`, `react-hooks`, `react-refresh`, `--max-warnings 0`), `tsc -b`, `node --test`, `vite build`.
  3. `Backend lint (ruff)`: root `ruff.toml` (`E`, `F`, `I`, `B`, `UP`, Python 3.11, line length 120) with `ruff check` and `ruff format --check`.
  4. `Migrations & RLS`: applies every migration and `provision_context` twice on an empty `pgvector/pgvector:pg16` database, requires a non-`SUPERUSER`/`BYPASSRLS` runtime role, and fails if any table with `tenant_id` (or `tenants`) is reachable by that role without FORCE ROW LEVEL SECURITY.
  5. `Backend tests (pytest + Postgres/RLS)`: full `pytest` against `pgvector/pgvector:pg16` + `redis:7-alpine` with the admin/runtime role pair; `REQUIRE_DB_TESTS=1` turns any skipped `tests/db` test into a failure, then `pip-audit` (only the documented `setuptools==69.5.1` build-pin advisories are ignored, because `face_recognition_models` still needs `pkg_resources`, plus the Pillow `ImageMath` advisory `CVE-2026-137940`, which has no fixed release and concerns a module the application never calls; `scripts/ci/README.md` lists both).
  6. `Security (secrets & npm audit)`: `gitleaks` over the pushed/PR commits and `npm audit --audit-level=high`.
  7. `Backend Docker image`: builds `apps/backend/Dockerfile` (no push, GitHub Actions layer cache) when the image inputs change.
  8. `Infra (shell lint, Terraform fmt, validate, tests)`: `scripts/ci/infra-checks.sh` when `infra/**` or a workflow changes, without AWS credentials: `shellcheck`, a checksum-verified `actionlint`, `terraform fmt`, `validate` and `terraform test`.
  9. `CI Pipeline` (`ci-gate`): fails if any job failed or was cancelled; skipped jobs count as success.
  No job of `ci.yml` requests `id-token` or cloud credentials; deployment lives in separate workflows that never run on pull requests (ADR-015).
- **CodeQL (`.github/workflows/codeql.yml`):** `security-extended` analysis for Python, JavaScript/TypeScript and Actions on PRs, pushes to `main` and `dev`, and weekly.
- **Dependabot (`.github/dependabot.yml`):** weekly grouped minor/patch updates for pip, npm, GitHub Actions and Terraform providers; monthly for the Docker base image. Major upgrades of `typescript`, `eslint`/`@eslint/*`, `lucide-react` and `@types/node` (kept in step with CI's Node 22), and minor/major bumps of the Docker `python` base image (kept on 3.11 like CI), are ignored, as is `numpy>=2.5` (requires Python 3.12+): these are deliberate migrations tracked as issues, not automatic bumps.
- **Local Push Lock (`.githooks/pre-push`):** activated via `core.hooksPath=.githooks` (`scripts/ci/install-git-hooks.sh`, root `npm install` `prepare`, `make install-hooks`, or `make install`). Runs `scripts/ci/run-test-pipeline.sh` (governance, ruff, `pytest`, frontend checks); deletion-only pushes skip it and `SKIP_PRE_PUSH=1` bypasses it locally (CI still enforces everything).

### ADR-007: Tenant-Customizable Page Colors with Logo-Derived Suggestions
- **Decision:** Client admins (`owner`/`admin`) customize their page colors from `/painel` → identity tab using one of three paths: a predefined palette (`PALETTES`), a palette suggested from their uploaded logo (`GET /api/v1/admin/branding/palette-suggestion`, also auto-requested after each logo upload), or six free colors (`background`, `surface`, `text`, `primary`, `secondary`, `accent`) sent as `PUT /api/v1/admin/branding {colors}` and stored as `palette = custom` in `tenant_branding.colors`.
- **Validation:** Custom colors must be lowercase `#rrggbb` with exactly the six keys and `text` contrast ≥ 4.5:1 against `background` and `surface` (enforced server-side by `normalize_colors` and mirrored in the panel, which blocks saving). Button label color is chosen at render time between white and dark ink for maximum contrast. Suggestions always satisfy the same rules.
- **Rendering:** A tenant whose `palette` equals its `theme_key` keeps the hand-tuned preset (Siqui, AnyClub, Apogee look unchanged). Any other palette overrides every color token while layout, copy, and motifs stay tied to `theme_key`; the hero "suas fotos" squiggle uses `accent` (thick stroke) + `primary` (thin stroke), and particles/footer waves use the derived `motifPalette`. The resolved canvas is cached per hostname (`fm_canvas:<host>` in `localStorage`) so `index.html` pre-paints custom backgrounds without a flash, and Hub transition veils use each client's resolved canvas.

### ADR-008: Durable Drive Reindexing and Atomic Gallery Replacement

- **Decision:** Each Drive import persists a run, a deduplicated file inventory and staged embeddings in tenant-scoped PostgreSQL tables. Workers take a shared event row lock to claim distinct files concurrently. Starting, retrying and reserving imports, saving outcomes, and promoting an index take the exclusive event row lock. Workers batch a file’s outcome and staged embeddings in one SQL statement and check for promotion without recounting the live index. A newer run supersedes the older run. Replacing live `event_faces`, the Drive source and credential, and the served counts and timestamp is one transaction. Public search reads matches and served metadata from one statement snapshot. Only authorized image requests and search prewarming write to the shared public image cache.
- **Recovery:** A scheduled Celery task reserves due files with expiring leases. Worker claims count as attempts. The worker writes its file outcome and staged vectors in one transaction after rechecking its run and lease. Redis carries Celery messages. PostgreSQL owns progress, retry deadlines and the work still due after a restart or partial dispatch. The runtime-only `list_drive_index_work()` function returns bounded work identifiers across tenants. Reservations, results and cleanup use tenant-scoped sessions. Legacy task messages are discarded on the new worker.
- **Admin progress:** The authenticated event API reports run counts independently of the served gallery. Admins can inspect failures and reset only failed files of the current failed run, with a fresh private Drive access token if required. A successful no-face file contributes to the photo count but has zero searchable embeddings.

### ADR-009: Process-wide Thumbnail Prewarming

- **Decision:** Search can offer its first 24 matched thumbnails to one best-effort queue per API process. The queue holds at most 48 pending files and runs up to four speculative fetches through a separate HTTP connection pool with a two-second deadline per fetch. It drops new work when full and pauses dispatch while visible cache misses are waiting.
- **Priority and recovery:** A visible request takes a queued file directly and joins a fetch already running for the same file and variant. It retries a failed speculative fetch through the visible HTTP pool using its own Drive credential. Published-event ownership is checked before cache or Drive access. The API lifespan cancels outstanding thumbnail work and closes both connection pools on shutdown.

### ADR-010: Host-aware Frontend Route Chunks

- **Decision:** The host-aware React Router entry point loads the Business Hub, public event page, client panel and Drive OAuth callback through separate lazy imports. The application shell owns the shared loading status and retains the prepainted tenant canvas across direct navigation and route changes. The public selfie upload path has its own image helpers so its bundle skips the Drive OAuth client.
- **Routing:** Client aliases and redirects are resolved by the existing router. The panel loads at `/painel`. A Drive callback loads on its callback route, then navigates to the panel after the exchange. Hub hosts load only their Hub route. Route chunk loading preserves the tenant canvas while the tenant context request is pending.

### ADR-011: Separate selfie and event detection, with ranked review photos

- **Decision:** The public client prepares the selfie locally when selected and only sends it on search. The API uses EXIF-corrected RGB at up to 1000px, HOG without upsampling and one upsampled retry on zero detections. Exactly one detected face is required. Drive workers scan at up to 1000px and revisit larger images at up to 1600px, adding detections with less than half the smaller box covered by any first-pass box. Both paths use the existing 128-D dlib model. Existing indexes stay searchable and gain additional detections on reindex.
- **Ranking:** Search all faces in the published event by exact Euclidean distance, retaining each file's closest face. The server permits a positive tolerance up to 0.6 inclusive. Below 0.5567551387797269, show results immediately and allow thumbnail prewarming. Flag the remaining accepted files with `needs_review` for an expandable section, excluded from the primary count and prewarming. Confidence is a legacy display score, never a probability.
- **Rationale:** The [historical replay](docs/dlib-threshold-replay-result.md) reduced false positives at the tighter cut but lost a true match. Preserve the outer range and use the cut only for presentation. The new detector paths need independent measurement on labeled events. Use the [event evaluation adapter](apps/backend/app/evaluation/README.md#event-search) for comparisons.

The Siqui pilot sets PUBLIC_SEARCH_PRIMARY_DISTANCE to 0.50 (exclusive) and PUBLIC_SEARCH_MAX_DISTANCE to 0.55 (inclusive). The server applies the lower of the requested tolerance and its configured maximum. Both thresholds are provisional pending labeled event validation. Other deployments retain the ADR-011 defaults.

### ADR-012: Siqui Cloud Run pilot with operator-hosted indexing

- The Cloud Run web image serves the compiled client and FastAPI on the same HTTPS hostname, registered out-of-band to the existing Siqui tenant. The single-client build links back to the client homepage. The API process performs selfie encoding and authorizes published-event image delivery. Thumbnail files are disposable per-instance cache.
- The operator machine runs Redis, a worker and one Beat scheduler against the same runtime database during imports. PostgreSQL retains pending work between sessions. Published albums can be searched and downloaded with the operator machine offline. The API entrypoint only starts Uvicorn.

### ADR-013: Multi-Selfie Search, LGPD Lifecycle, Self-Service Hub, Storage Abstraction & Dual-Mode (Free + Paid) Events

- **Multi-selfie search:** `POST /api/v1/public/events/{event_id}/search` accepts either `target_face` or `target_faces` (1–3 selfies, e.g., frontal + side profiles) and requires explicit LGPD consent (`consent_accepted`). `pgvector` queries match by the minimum Euclidean distance across all submitted selfie vectors without raising global tolerance.
- **LGPD compliance & analytics:** Events persist `retention_days`, `expires_at`, and aggregate non-PII counters (`search_count`, `zero_result_count`, `download_count`). Hourly Beat task `events.purge_expired_events` purges expired vectors via `list_expired_events()` (`SECURITY DEFINER`) + tenant-scoped sessions. The counters are best-effort: a public search or download waits at most `EVENT_COUNTER_LOCK_TIMEOUT_MS` (default 200 ms) for the event row lock and skips its increment otherwise, so an import promotion (ADR-008) never blocks public search or image delivery. End users can file Art. 18 removal requests (`POST /api/v1/public/events/{event_id}/removal-requests`) resolved by client admins in `/painel`.
- **Hub categories & self-service signup:** `tenant_branding` adds `category` (`esportes`, `festas`, `comunidades`, `corporativo`) and `listed_on_hub`. Root Hub (`/app`) filters listed clients by category and exposes `/cadastro` (`POST /api/v1/hub/signup`), which provisions a new tenant + owner via the narrowly scoped `SECURITY DEFINER` function `public.register_self_service_tenant(...)`, keeping `app_runtime` free of direct write privileges on `tenants`, `tenant_domains`, and `tenant_memberships`.
- **Pluggable media storage & watermarking:** `StorageBackend` (`LocalDiskStorage` default under `LOCAL_STORAGE_DIR`, swappable for R2/S3) backs direct admin photo uploads (`POST /api/v1/admin/events/{event_id}/photos`, `event_photos` table under FORCE RLS). Server-side diagonal Pillow watermarking applies to `thumb` and `preview` when `delivery_mode = 'paid'` or `watermark_enabled = true`.
- **Dual delivery mode (`free` vs `paid`):** Events support `delivery_mode`, `price_per_photo_cents`, and progressive `bundle_pricing`. Paid events lock `size=full` with `402` unless a valid `download_grants` token (`?grant=`) is provided. `POST /api/v1/public/events/{event_id}/orders` creates Pix orders via pluggable `PaymentGateway` (`MockPaymentGateway` in local dev, with `confirm-mock` returning immediate download grants).

### ADR-014: Scalable Branded Photo Share Studio & Animated Frames (Siqui First)

- **Decision:** Provide a tenant-extensible client-side Share Studio (`apps/frontend/src/lib/share-studio/` + `PhotoShareStudio`) integrated into search result cards and `ImageDetailModal`. Each `ClientThemeKey` registers a `ShareBrandProfile` in `SHARE_BRAND_REGISTRY` with an explicit `enabled` flag and an array of `ShareFramePreset` Canvas 2D renderers.
- **Initial Rollout:** Enabled on `siqui` with four groovy visual presets (`Ondas Siqui`, `Mosaico Cores`, `Polaroid Pista`, `Selo Siqui`) across Stories (9:16), Feed (4:5), and Square (1:1) formats. Other tenants (`anyclub`, `apogee`, `custom`) stay disabled in the registry until their own preset packs are added.
- **Media Export & Delivery:** Renders high-resolution static PNGs and 5-second seamless-loop animated frame videos (`canvas.captureStream(30)` + `MediaRecorder` preferring `video/mp4` with `video/webm` fallback). Shares via Web Share API Level 2 (`navigator.share({ files })`) for native Stories/WhatsApp sheets on mobile, falling back to automatic download + WhatsApp link on desktop. Respects paid-event locks (`!isPaidEvent || isUnlocked`).

### ADR-015: AWS Deployment with CloudFront, a Single EC2 Instance and Terraform

- **Decision:** One CloudFront distribution serves every hostname. The default behavior reads the Vite build from a private S3 bucket (OAC), with a viewer-request function rewriting extensionless paths to `/index.html`; no distribution-wide error rewriting, so API `404`s pass through. `/api/*` goes uncached to a single EC2 instance running API, Celery worker, Beat and Redis under Docker Compose, with the viewer `Host`, cookies and query strings preserved (ADR-001, ADR-004). Everything is Terraform under `infra/terraform` (see `infra/terraform/README.md`).
- **Origin hop:** CloudFront reaches the instance over HTTP on the origin port and adds one origin header, `X-Origin-Verify`, with a Terraform-generated shared secret. The security group admits that port only from the CloudFront origin-facing prefix list, and the `OriginGate` ASGI middleware (outermost, active whenever `ORIGIN_VERIFY_SECRETS` is set) answers `403` to any request without a valid secret before routing or tenant resolution, so another CloudFront distribution cannot reach the API with a forged `Host`. A request that passed the gate is treated as HTTPS, because the `/api/*` behavior redirects every HTTP viewer and CloudFront drops `X-Forwarded-Proto` even when it is configured as an origin header; that behavior MUST keep `redirect-to-https`. `X-Forwarded-Proto`, `X-Forwarded-Host` and `X-Forwarded-For` are never trusted (ADR-001). The secret lives in Terraform state, the distribution configuration and a SecureString parameter, and rotates without downtime by accepting two versions. There is no SSH; operators use SSM Session Manager and IMDSv2 is required.
- **Database:** PostgreSQL 16 with `pgvector` runs on a private, encrypted, single-AZ RDS instance reachable only from the backend instance security group, with TLS forced, seven days of automated backups and deletion protection. RDS keeps the master password in Secrets Manager; it never enters Terraform state. The master user is the migration owner and is used only from the operator machine (or a GitHub job in the protected `production` environment) through an SSM port-forwarding session via the instance; migrations, `provision_context` and `provision_tenant` run there. ADR-002 is unchanged: the API and worker connect only as `app_runtime`.
- **Configuration & secrets:** Runtime settings live in SSM Parameter Store under `/<project>/<environment>/backend`. Secrets are SecureString placeholders created write-only, set out-of-band and absent from Terraform state and the repository. `DATABASE_URL` is always the `app_runtime` URL; `DATABASE_ADMIN_URL` MUST NEVER be stored on the instance or in a parameter the instance can read (ADR-002).
- **Deploys:** The backend image is built from `apps/backend` (target `api`), tagged with the git SHA in an immutable ECR repository, and rolled out by a Terraform-managed SSM Command document whose only input is that tag. The document carries the Compose file (API, one worker with the only Beat, Redis) and the rollout script, which renders the environment from SSM into a root-only file, refuses placeholders, missing settings and `DATABASE_ADMIN_URL`, waits for health and rolls back to the previous tag on failure. The frontend build is synced to S3 with immutable hashed assets and a `no-cache` `index.html`. Scripts live in `infra/deploy`. Migrations stay a manual operator step.
- **Continuous deployment:** Production follows `main`, and it stays off until the `AWS_DEPLOY_ROLE_ARN` repository variable exists. `.github/workflows/deploy.yml` runs on pushes to `main` and on `workflow_dispatch`, never on pull requests, `workflow_run` or `pull_request_target`. It refuses to deploy unless the `main` ruleset of ADR-006 is active, waits for the CI run of that push to succeed, and deploys the backend when its image inputs or instance files changed and the frontend when `apps/frontend` changed, backend first, inside one non-cancelling concurrency group. Changes are measured against the last deployed commit of each component, kept as GitHub deployments (`production-backend`, `production-frontend`) and re-read while holding the deploy lock, so a failed, superseded or re-run execution neither loses a change nor moves production backwards. Only commits that belong to `main` and whose push CI succeeded are deployed, including manual redeploys and rollbacks. Repository build code for the frontend runs in a job with no cloud credentials, no `id-token` and no write permission; the jobs that hold the deploy role run only the scripts of `infra/deploy` from `main`, and the backend image is built inside BuildKit without secrets or build arguments, with a layer cache kept in a separate ECR repository that only the deploy role writes, never the shared GitHub Actions cache. Actions in the deployment workflows are pinned to commit SHAs. The deploy job does not use the `production` environment, so it needs no approval; the merge ruleset is the control. A backend deploy that depends on changed instance files waits for Terraform: `deploy-backend.sh` refuses to roll while the deploy document in AWS does not carry the repository's instance files, and the deploy is run again after the apply. Terraform is applied from the operator machine by default; `.github/workflows/terraform.yml` is an optional, inert-by-default path that plans and applies inside the `production` environment with an approval before each, applies only a plan identical to the reviewed one, and then deploys the newest commit of `main` with a green CI.
- **CI access:** GitHub Actions assumes IAM roles through OIDC, with no long-lived keys: a deploy role (frontend bucket sync, invalidations, ECR push, `ssm:SendCommand` and `ssm:GetDocument` limited to the deploy document, with no arbitrary shell), a Terraform plan role, a Terraform apply role and a migrate role (port forwarding through the instance; reading the master secret is opt-in). Trust is built from the repository's OIDC subject prefix (`github_subject_prefix`, which carries the immutable owner and repository IDs when GitHub issues them). Plan, apply and migrate trust only the protected `production` environment; deploy also trusts `main`; none trusts pull requests.
- **Optional domain:** Without `domain_name` the distribution uses its `*.cloudfront.net` certificate and the Hub answers on the distribution domain. With it, Route 53 and an ACM certificate cover the apex, `www` and wildcard client subdomains, and `HUB_HOSTS` / `APP_BASE_DOMAIN` derive from the domain.
- **Known limitation:** `STORAGE_BACKEND=local` keeps directly uploaded media (ADR-013) on the instance root volume with no backup; replacing the instance loses it.
- **Status:** ADR-012 and its Neon database remain the live deployment until cutover, when data moves to RDS and ADR-012 is superseded.

### ADR-016: Product Name Euaki

- **Decision:** The product, formerly named Face Match, is called **euaki** (rendered all-lowercase in the UI wordmark and titles). User-facing text, page titles, the API title, default watermark and mock Pix labels, brand components and living documentation use the new name. The euaki brand mark is a bold tilted lowercase `e` monogram (`#0F1115`) with a negative-space 4-point camera flash star accented in golden yellow (`#F5C518`), paired with the neutral gallery Hub palette (`#F7F8FA` / `#FFFFFF` / `#0F1115` / `#F5C518`).
- **Preserved technical identifiers:** The repository (`gustavobftorres/face-match`), the Terraform `project` default and everything derived from it (`facematch-*` resources, `/facematch/...` parameters, `/opt/facematch`, database names), `FACEMATCH_*` and `FACE_MATCH_*` environment variables, `fm_*` cookies and storage keys, and example `facematch.*` domains keep the old name. AWS resource descriptions in `.tf` files also keep it, because changing a security group description replaces the group. Renaming any of these is a separate infrastructure migration.
- **History:** Dated plans in `docs/superpowers/plans` keep the name in use when they were written.

### ADR-017: Participant and organizer landing page

- Hub hosts serve the public landing at `/` and the separately loaded directory at `/app`. The landing embeds a direct event search bar (forwarding queries to `/app?q=...`) and a live preview of public Hub brands and published albums (`GET /api/v1/hub/clients`, shared via `sessionStorage` cache) so participants reach active events or `/app` immediately, without exposing organizer flows. Photo search calls to action and client links back to the directory lead to `/app`. Unknown Hub paths display a not-found page without redirecting. Client subdomain homepages, direct event links and standalone builds retain their existing entry points. Organizer pricing appears at the end. The landing uses illustrative photos and links to `euakicontato@gmail.com` for individual quotes. It collects no selfies or lead data and lists no fixed prices.

### ADR-018: Separate participant navigation from organizer access

- Public discovery at `/app`, brand pages and event links never offer organizer signup, login or panel navigation, including to signed-in organizers. The landing retains commercial information and contact. Organizer onboarding at `/cadastro` remains a direct, separate flow. The tenant panel has a single direct entry at `/painel`. Retire the old UI aliases `/manage` and `/admin`. Drive OAuth still returns to the panel. The API authorization and tenant isolation rules of ADR-001, ADR-002 and ADR-004 remain in force.
- Keep listed brands with zero published albums discoverable. Show availability without promising publication dates. Their branded empty view offers public discovery and an optional Instagram link, with no selfie controls. Standalone builds omit the directory action. Unavailable event links and loading errors must not imply an album is coming.
- **Deferred proposal** — [Euaki Studio, issue #86](https://github.com/gustavobftorres/face-match/issues/86) describes a separate organizer workspace with sign-in, a membership-scoped brand switcher and a public preview. Review that issue before designing organizer access. Central sign-in and cross-host sessions require a separate decision. This delivery introduces neither.

---

## 3. Client Onboarding & Operations Runbook

All provisioning commands run out-of-band with the privileged owner URL (`DATABASE_ADMIN_URL` / `DATABASE_URL` of migration owner), never via HTTP:

1. **Apply migrations:**
   ```bash
   cd apps/backend && DATABASE_URL=<owner-url> venv/bin/python -m app.db.migrate
   ```
2. **Create the runtime login role (once per database cluster), connected as the owner via SQL:**
   ```sql
   CREATE ROLE app_runtime LOGIN PASSWORD '<strong-password>' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
   ```
   Do not make it the owner of the database, schema `public` or any table, and do not grant it `CREATEROLE` or membership in the owner, any `SUPERUSER`/`BYPASSRLS` role, or `pg_read_all_data` / `pg_write_all_data` / `pg_*_server_*` predefined roles. On managed providers (e.g. Neon), roles created through the provider console are typically members of a privileged provider role and will be rejected at startup; create the role with SQL instead.
3. **Grant least-privilege runtime permissions:**
   ```bash
   cd apps/backend && DATABASE_URL=<owner-url> venv/bin/python -m app.db.provision_context app_runtime
   ```
4. **Point the application at the runtime role:** set `DATABASE_URL=postgresql://app_runtime:<strong-password>@<host>/<db>` in `.env` / `.env.local` (API and Celery worker), and keep the owner URL only in `DATABASE_ADMIN_URL` for migrations and provisioning. The API and the worker verify the role at startup and refuse to start with the owner URL or any other privileged role (ADR-002).
5. **Provision a new client (Google invite and/or initial email+password):**
   ```bash
   cd apps/backend && DATABASE_URL=<owner-url> venv/bin/python -m app.db.provision_tenant \
     --name "Client Name" \
     --slug client-slug \
     --hostname client-slug.example.com \
     --owner-email owner@client.com \
     --owner-password "<strong-password>" \
     --theme-key custom \
     --tagline "Short brand tagline" \
     --instagram-url "https://www.instagram.com/client/"
   ```
6. **Seed initial clients (Siqui, AnyClub, Apogee) and migrate Siqui's existing Drive album:**
   ```bash
   cd apps/backend && DATABASE_URL=<owner-url> venv/bin/python -m scripts.seed_initial_clients
   ```

---

## 4. Engineering & Documentation Governance

1. **Zero In-Code Comments:** Source files (`.py`, `.ts`, `.tsx`, `.sql`, `.css`, `.mjs`) MUST contain zero comments and zero docstrings. Code clarity comes from naming and modularity.
2. **Markdown Documentation Mandatory:**
   - Every directory/module MUST contain an up-to-date `README.md` explaining its responsibility, file relationships, and main input/output flows.
   - Any new business rule, access policy, tenant/theme addition, or architectural decision MUST be recorded in this `AGENTS.md`.
3. **No Hardcoded Secrets or URLs:** Credentials, DB URLs, base domains, hub hosts, and cookie flags MUST come from environment variables (`.env` / `.env.local`).
4. **Tests Before Completion:** Every change to RLS, auth, public search, or frontend APIs must pass backend `pytest` and frontend `npm test && npm run build`.

---

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues (`gustavobftorres/face-match`) via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: root `GLOSSARY.md` plus ADRs in section 2 of this `AGENTS.md`. See `docs/agents/domain.md`.
