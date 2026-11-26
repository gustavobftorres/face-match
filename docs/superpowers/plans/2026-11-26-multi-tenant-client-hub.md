# Multi-Tenant Client Hub, Branded Event Galleries & Client Control Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a subdomain-based multi-tenant platform with a Face Match Business Hub at the root domain, dedicated branded public event hubs for Siqui, AnyClub, and Apogee (zero login required for photo search), a dual-auth (Email/Password + Google) Client Control Panel for managing events and Google Drive indexing backed by PostgreSQL RLS + `pgvector`, and permanent architectural/business governance in `AGENTS.md`.

**Architecture:** The root domain (`HUB_HOSTS`) renders the Face Match Hub in its own clean neutral editorial identity and links to each client's subdomain (`siqui.*`, `anyclub.*`, `apogee.*`). Subdomain requests resolve the active tenant strictly from the HTTP `Host` header, run inside PostgreSQL `FORCE ROW LEVEL SECURITY` (`app.tenant_id`) with a non-superuser/non-`BYPASSRLS` runtime role, serve public published events + `pgvector` face search + Drive image cache without requiring user login, and gate event/Drive creation and branding management behind host-scoped client sessions supporting both `scrypt` password login and Google Identity Sign-In.

**Tech Stack:** FastAPI, psycopg 3, PostgreSQL 18 + pgvector/lakebase_vector (Neon), Celery + Redis, React 19, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion, Lucide React, pytest, Node test runner.

## Global Constraints

- **Zero Tolerance for In-Code Comments:** Never write inline comments, block comments, SQL comments, or docstrings in any created or modified source file; strip existing comments from modified files.
- **Modular Architecture:** Keep files focused with a single clear responsibility; separate themes, API clients, UI components, services, workers, and route pages into distinct modules.
- **Mandatory Directory Documentation:** Every new or modified directory MUST contain an accurate `README.md` documenting purpose, internal architecture, and usage/data flow.
- **Permanent Business & Architecture Registry:** Record all business rules, architectural decisions, client identities, and onboarding workflows in root `AGENTS.md`.
- **Security & Configuration:** Zero hardcoded secrets, passwords, or raw environment URLs; load all configuration via `.env` / `.env.local` and derive subdomain links dynamically from request host/config.
- **Access Rules:** End users search published event photos without login; creating/editing/deleting events or indexing Google Drives requires an authenticated client (`owner`/`admin`) belonging to that tenant.
- **Visual Brand Preservation:** Keep Siqui's existing groovy retro warm identity (`#FCF9F2`, `#E6511A`, `#F7B519`, `#BA78D3`, `#6D238E`, `#F383AA`, `#82C5B6`, `DaisyMark`, `SquiggleUnderline`, `AntigravityParticles`, `WaveHorizon`) intact for Siqui; apply distinct identities to Face Match Hub, AnyClub (`@anyclubfl`), and Apogee (`@apogeefln`).

---

## File Structure Map

### Documentation & Config
- Create: `AGENTS.md`
- Modify: `README.md`, `.env.example`, `apps/backend/.env.example`, `apps/frontend/.env.example`
- Modify: `apps/backend/app/core/config.py`, `apps/backend/app/core/README.md`

### Backend Database, Services, Workers & API
- Create: `apps/backend/app/db/migrations/006_client_hub_and_pgvector_events.sql`
- Create: `apps/backend/app/services/password_service.py`
- Create: `apps/backend/app/services/event_face_store.py`
- Create: `apps/backend/app/api/hub.py`
- Create: `apps/backend/app/api/public_events.py`
- Create: `apps/backend/app/workers/event_drive_tasks.py`
- Create: `apps/backend/scripts/seed_initial_clients.py`
- Modify: `apps/backend/app/services/branding.py`, `apps/backend/app/services/README.md`
- Modify: `apps/backend/app/db/provision_context.py`, `apps/backend/app/db/provision_tenant.py`, `apps/backend/app/db/README.md`
- Modify: `apps/backend/app/api/tenant_context.py`, `apps/backend/app/api/app_session.py`, `apps/backend/app/api/tenant_admin.py`, `apps/backend/app/api/endpoints.py`, `apps/backend/app/api/README.md`
- Modify: `apps/backend/app/core/celery_app.py`, `apps/backend/app/workers/README.md`, `apps/backend/app/main.py`, `apps/backend/scripts/README.md`
- Test: `apps/backend/tests/test_password_service.py`, `apps/backend/tests/test_hub_and_public_events.py`, `apps/backend/tests/test_branding.py`

### Frontend Themes, API, Hub, Client Hub & Control Panel
- Modify: `apps/frontend/vite.config.ts`, `apps/frontend/src/main.tsx`, `apps/frontend/src/app/globals.css`
- Create: `apps/frontend/src/lib/host.ts`
- Modify: `apps/frontend/src/lib/tenant-api.ts`, `apps/frontend/src/lib/README.md`, `apps/frontend/tests/tenant-api.test.mjs`
- Create: `apps/frontend/src/themes/types.ts`, `apps/frontend/src/themes/registry.ts`, `apps/frontend/src/themes/brand-marks.tsx`, `apps/frontend/src/themes/README.md`
- Create: `apps/frontend/src/app/hub/page.tsx`, `apps/frontend/src/app/hub/README.md`, `apps/frontend/src/app/hub/components/hub-header.tsx`, `apps/frontend/src/app/hub/components/hub-hero.tsx`, `apps/frontend/src/app/hub/components/client-showcase-grid.tsx`, `apps/frontend/src/app/hub/components/recent-events-strip.tsx`, `apps/frontend/src/app/hub/components/README.md`
- Create: `apps/frontend/src/app/client/page.tsx`, `apps/frontend/src/app/client/README.md`, `apps/frontend/src/app/client/components/client-shell.tsx`, `apps/frontend/src/app/client/components/client-hero.tsx`, `apps/frontend/src/app/client/components/event-selector.tsx`, `apps/frontend/src/app/client/components/README.md`
- Create: `apps/frontend/src/app/client/panel/page.tsx`, `apps/frontend/src/app/client/panel/README.md`, `apps/frontend/src/app/client/panel/components/client-login-card.tsx`, `apps/frontend/src/app/client/panel/components/event-drive-manager.tsx`, `apps/frontend/src/app/client/panel/components/branding-settings-card.tsx`, `apps/frontend/src/app/client/panel/components/README.md`
- Modify: `apps/frontend/src/app/components/search-results-grid.tsx`, `apps/frontend/src/app/components/search-results-panel.tsx`, `apps/frontend/src/app/components/selfie-uploader.tsx`, `apps/frontend/src/app/components/image-detail-modal.tsx`, `apps/frontend/src/app/components/README.md`, `apps/frontend/src/app/README.md`

---

### Task 1: Governance (`AGENTS.md`) and Multi-Tenant Config Foundation

**Files:**
- Create: `AGENTS.md`
- Modify: `apps/backend/app/core/config.py`
- Modify: `apps/backend/app/core/README.md`
- Modify: `.env.example`, `apps/backend/.env.example`, `apps/frontend/.env.example`
- Test: `apps/backend/tests/core/test_config_hub.py`

**Interfaces:**
- Produces in `app.core.config.Settings`:
  - `APP_BASE_DOMAIN: str` (default `"localhost"`)
  - `HUB_HOSTS: list[str]` (default `["localhost", "127.0.0.1"]`)
  - `SESSION_COOKIE_SECURE: bool` (default `True`)
  - `DATABASE_ADMIN_URL: str` (default `""`)
  - `is_hub_host(hostname: str) -> bool` helper on `Settings`

- [ ] **Step 1: Write the failing config test**

Create `apps/backend/tests/core/test_config_hub.py`:

```python
from app.core.config import Settings


def test_settings_identifies_hub_hosts_case_insensitively():
    cfg = Settings(HUB_HOSTS=["localhost", "facematch.com", "www.facematch.com"], APP_BASE_DOMAIN="facematch.com")
    assert cfg.is_hub_host("localhost") is True
    assert cfg.is_hub_host("FACEMATCH.COM") is True
    assert cfg.is_hub_host("www.facematch.com") is True
    assert cfg.is_hub_host("siqui.facematch.com") is False
    assert cfg.is_hub_host("siqui.localhost") is False


def test_settings_defaults_secure_cookie_true():
    cfg = Settings(_env_file=None)
    assert cfg.SESSION_COOKIE_SECURE is True
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/backend && venv/bin/python -m pytest tests/core/test_config_hub.py -v`
Expected: FAIL with `AttributeError: 'Settings' object has no attribute 'is_hub_host'`

- [ ] **Step 3: Update `apps/backend/app/core/config.py` (zero comments) and `.env.example` files**

Replace `apps/backend/app/core/config.py`:

```python
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = (
    BACKEND_ROOT.parent.parent
    if BACKEND_ROOT.name == "backend" and BACKEND_ROOT.parent.name == "apps"
    else BACKEND_ROOT
)


class Settings(BaseSettings):
    API_V1_STR: str = "/api/v1"
    PROJECT_NAME: str = "Face Match"
    REDIS_URL: str = "redis://localhost:6379/0"
    ALLOWED_ORIGINS: list[str] = ["*"]
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:3000/auth/callback"
    DATABASE_URL: str = ""
    DATABASE_URL_UNPOOLED: str = ""
    DATABASE_ADMIN_URL: str = ""
    GALLERY_DISPATCHER_DATABASE_URL: str = ""
    APP_BASE_DOMAIN: str = "localhost"
    HUB_HOSTS: list[str] = ["localhost", "127.0.0.1"]
    SESSION_COOKIE_SECURE: bool = True
    FACE_MATCH_DB_PATH: str = str(BACKEND_ROOT / "face_match_embeddings.db")
    THUMBNAIL_CACHE_DIR: str = str(BACKEND_ROOT / ".cache" / "thumbnails")
    PREWARM_THUMBNAILS_ON_SEARCH: bool = True
    DRIVE_EMBEDDED_FOLDER_URL: str = "https://drive.google.com/embeddedfolderview?id={folder_id}"
    DRIVE_PUBLIC_FILE_VIEW_URL: str = "https://drive.google.com/file/d/{file_id}/view"
    DRIVE_PUBLIC_DOWNLOAD_URL: str = "https://drive.usercontent.google.com/download?id={file_id}&export=download"
    DRIVE_PUBLIC_UC_DOWNLOAD_URL: str = "https://drive.google.com/uc?id={file_id}&export=download"
    DRIVE_PUBLIC_THUMBNAIL_URL: str = "https://drive.google.com/thumbnail?id={file_id}&sz=w800"
    DRIVE_FAST_THUMBNAIL_URL: str = "https://lh3.googleusercontent.com/d/{file_id}=w{width}"
    DRIVE_THUMBNAIL_SIZE_URL: str = "https://drive.google.com/thumbnail?id={file_id}&sz=w{width}"
    DRIVE_API_FILE_MEDIA_URL: str = "https://www.googleapis.com/drive/v3/files/{file_id}?alt=media"

    model_config = SettingsConfigDict(
        env_file=(
            str(REPO_ROOT / ".env"),
            str(REPO_ROOT / ".env.local"),
            str(BACKEND_ROOT / ".env"),
            str(BACKEND_ROOT / ".env.local"),
            ".env",
            ".env.local",
        ),
        case_sensitive=True,
        extra="ignore",
    )

    def is_hub_host(self, hostname: str) -> bool:
        normalized = hostname.strip().lower().split(":", 1)[0]
        return normalized in {entry.strip().lower() for entry in self.HUB_HOSTS}


settings = Settings()
for _env_attr in (
    "REDIS_URL",
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "DATABASE_ADMIN_URL",
    "GALLERY_DISPATCHER_DATABASE_URL",
    "APP_BASE_DOMAIN",
):
    _env_val = getattr(settings, _env_attr, "")
    if isinstance(_env_val, str):
        setattr(settings, _env_attr, _env_val.strip("'\" \n"))
```

- [ ] **Step 4: Create root `AGENTS.md` and update `apps/backend/app/core/README.md` and `.env.example` files**

Write `AGENTS.md` recording:
1. Product Domain & Business Rules (Hub → Clients → N Events; public selfie search without login; mandatory authenticated client login for creating/editing/deleting events and indexing Drives; strict tenant isolation).
2. Architectural Decision Records (ADR-001 Subdomain Routing via `Host` + dynamic Hub links; ADR-002 PostgreSQL `FORCE ROW LEVEL SECURITY` + non-privileged runtime role; ADR-003 `pgvector` `event_faces` + Drive image cache instead of `bytea` DB image storage; ADR-004 Hybrid Client Auth combining `scrypt` email/password and Google Identity Sign-In with CSRF + `Origin` enforcement; ADR-005 Visual Identity Catalog: Face Match Hub neutral editorial + dedicated client themes `siqui`, `anyclub`, `apogee`).
3. Initial Clients Registry (`siqui` / `@_siqui`, `anyclub` / `@anyclubfl`, `apogee` / `@apogeefln`) and CLI onboarding runbook (`provision_tenant`).
4. Mandatory Documentation & Code Governance (record all future business/architecture decisions in `AGENTS.md`, keep per-directory `README.md` current, zero in-code comments, no hardcoded secrets/routes).

- [ ] **Step 5: Run test to verify it passes**

Run: `cd apps/backend && venv/bin/python -m pytest tests/core/test_config_hub.py -v`
Expected: PASS (2 passed)

- [ ] **Step 6: Commit**

```bash
git add AGENTS.md .env.example apps/backend/.env.example apps/frontend/.env.example apps/backend/app/core/config.py apps/backend/app/core/README.md apps/backend/tests/core/test_config_hub.py
git commit -m "docs: add AGENTS.md governance and multi-tenant host config"
```

---

### Task 2: Database Migration `006`, Password Hashing, Brand Palettes & Provisioning CLI

**Files:**
- Create: `apps/backend/app/db/migrations/006_client_hub_and_pgvector_events.sql`
- Create: `apps/backend/app/services/password_service.py`
- Create: `apps/backend/scripts/seed_initial_clients.py`
- Modify: `apps/backend/app/services/branding.py`
- Modify: `apps/backend/app/db/provision_context.py`
- Modify: `apps/backend/app/db/provision_tenant.py`
- Modify: `apps/backend/app/db/README.md`, `apps/backend/app/services/README.md`, `apps/backend/scripts/README.md`
- Test: `apps/backend/tests/test_password_service.py`, `apps/backend/tests/test_branding.py`

**Interfaces:**
- Produces in `app.services.password_service`:
  - `hash_password(password: str) -> str`
  - `verify_password(password: str, stored_hash: str | None) -> bool`
- Produces in `app.services.branding`:
  - `PALETTES` keys include `siqui`, `anyclub`, `apogee` alongside existing palettes (`violet`, `ocean`, `forest`, `sunset`, `graphite`)
  - `THEME_KEYS = frozenset({"siqui", "anyclub", "apogee", "custom"})`
- Produces in `006_client_hub_and_pgvector_events.sql`:
  - `users.password_hash`, nullable `users.google_subject`, unique index `idx_users_email_lower`
  - `tenant_branding.theme_key`, `tenant_branding.tagline`, `tenant_branding.instagram_url`
  - `events.drive_folder_id`, `events.drive_access_token`, `events.photo_count`, `events.faces_count`, `events.index_status`, `events.indexed_at`
  - `public.event_faces` table with `FORCE ROW LEVEL SECURITY`
  - `public.list_public_hub_clients()` `SECURITY DEFINER` function

- [ ] **Step 1: Write the failing password service and branding tests**

Create `apps/backend/tests/test_password_service.py`:

```python
import pytest

from app.services.password_service import hash_password, verify_password


def test_password_roundtrip_and_rejection():
    encoded = hash_password("correct-horse-battery-staple")
    assert encoded.startswith("scrypt$")
    assert verify_password("correct-horse-battery-staple", encoded) is True
    assert verify_password("wrong-password", encoded) is False
    assert verify_password("anything", None) is False
    assert verify_password("anything", "invalid-format") is False


def test_short_password_rejected():
    with pytest.raises(ValueError):
        hash_password("short")
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/backend && venv/bin/python -m pytest tests/test_password_service.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'app.services.password_service'`

- [ ] **Step 3: Implement `password_service.py`, `branding.py`, `006_client_hub_and_pgvector_events.sql`, `provision_context.py`, `provision_tenant.py`, and `seed_initial_clients.py`**

Create `apps/backend/app/services/password_service.py`:

```python
import base64
import hashlib
import hmac
import secrets

SCRYPT_N = 2**14
SCRYPT_R = 8
SCRYPT_P = 1
KEY_LEN = 32
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


def hash_password(password: str) -> str:
    if not isinstance(password, str) or not (MIN_PASSWORD_LENGTH <= len(password) <= MAX_PASSWORD_LENGTH):
        raise ValueError("Password must be between 8 and 128 characters")
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        dklen=KEY_LEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    hash_b64 = base64.b64encode(derived).decode("ascii")
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt_b64}${hash_b64}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not password or not stored_hash or len(password) > MAX_PASSWORD_LENGTH:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    try:
        n = int(parts[1])
        r = int(parts[2])
        p = int(parts[3])
        salt = base64.b64decode(parts[4].encode("ascii"))
        expected = base64.b64decode(parts[5].encode("ascii"))
    except (ValueError, TypeError):
        return False
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=n,
        r=r,
        p=p,
        dklen=len(expected),
    )
    return hmac.compare_digest(derived, expected)
```

Update `apps/backend/app/services/branding.py` (add `siqui`, `anyclub`, `apogee` palettes and `THEME_KEYS`, zero comments):

```python
import hashlib
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

MAX_LOGO_UPLOAD_BYTES = 1024 * 1024
MAX_LOGO_SOURCE_SIDE = 4096
MAX_LOGO_SOURCE_PIXELS = 12_000_000
LOGO_BOUND = 512
MAX_LOGO_OUTPUT_BYTES = 500_000
_ALLOWED_FORMATS = {"PNG", "JPEG", "WEBP"}
THEME_KEYS = frozenset({"siqui", "anyclub", "apogee", "custom"})

PALETTES: dict[str, dict[str, str]] = {
    "violet": {"primary": "#5934c9", "secondary": "#3b2a73", "accent": "#7c4dff", "background": "#faf9ff", "surface": "#ffffff", "text": "#231a39"},
    "ocean": {"primary": "#0b5fa5", "secondary": "#083b66", "accent": "#1f8fd6", "background": "#f4f9fd", "surface": "#ffffff", "text": "#10243a"},
    "forest": {"primary": "#1d6b43", "secondary": "#134a2e", "accent": "#2e9e63", "background": "#f5faf6", "surface": "#ffffff", "text": "#14281d"},
    "sunset": {"primary": "#b4421a", "secondary": "#7a2a0e", "accent": "#e0662f", "background": "#fff8f4", "surface": "#ffffff", "text": "#33190e"},
    "graphite": {"primary": "#374151", "secondary": "#1f2937", "accent": "#6b7280", "background": "#f7f8f9", "surface": "#ffffff", "text": "#111827"},
    "siqui": {"primary": "#c83f0f", "secondary": "#6d238e", "accent": "#f7b519", "background": "#fcf9f2", "surface": "#ffffff", "text": "#211e1d"},
    "anyclub": {"primary": "#c61f61", "secondary": "#9d174d", "accent": "#ff6f4a", "background": "#faf6f0", "surface": "#ffffff", "text": "#1c1917"},
    "apogee": {"primary": "#0047d1", "secondary": "#0b1020", "accent": "#0057ff", "background": "#f5f2eb", "surface": "#ffffff", "text": "#0b1020"},
}
DEFAULT_PALETTE = "violet"
```

*(Include `contrast_ratio`, `InvalidLogo`, `process_logo`, `_fit`, `logo_token` verbatim without comments.)*

Create `apps/backend/app/db/migrations/006_client_hub_and_pgvector_events.sql` (zero SQL comments):

```sql
DO $$
BEGIN
    BEGIN
        CREATE EXTENSION IF NOT EXISTS lakebase_vector CASCADE;
    EXCEPTION WHEN feature_not_supported OR undefined_file THEN
        CREATE EXTENSION IF NOT EXISTS vector;
    END;
END $$;

ALTER TABLE public.users
    ALTER COLUMN google_subject DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS password_hash text;

ALTER TABLE public.users
    DROP CONSTRAINT IF EXISTS users_auth_method_check;
ALTER TABLE public.users
    ADD CONSTRAINT users_auth_method_check
    CHECK (google_subject IS NOT NULL OR (email IS NOT NULL AND password_hash IS NOT NULL));

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower
    ON public.users (lower(email))
    WHERE email IS NOT NULL;

ALTER TABLE public.tenant_branding
    ADD COLUMN IF NOT EXISTS theme_key text NOT NULL DEFAULT 'custom'
        CHECK (theme_key IN ('siqui', 'anyclub', 'apogee', 'custom')),
    ADD COLUMN IF NOT EXISTS tagline text CHECK (tagline IS NULL OR length(tagline) <= 240),
    ADD COLUMN IF NOT EXISTS instagram_url text CHECK (instagram_url IS NULL OR length(instagram_url) <= 255);

ALTER TABLE public.events
    ADD COLUMN IF NOT EXISTS drive_folder_id text,
    ADD COLUMN IF NOT EXISTS drive_access_token text,
    ADD COLUMN IF NOT EXISTS photo_count integer NOT NULL DEFAULT 0 CHECK (photo_count >= 0),
    ADD COLUMN IF NOT EXISTS faces_count integer NOT NULL DEFAULT 0 CHECK (faces_count >= 0),
    ADD COLUMN IF NOT EXISTS index_status text NOT NULL DEFAULT 'idle'
        CHECK (index_status IN ('idle', 'indexing', 'ready', 'failed')),
    ADD COLUMN IF NOT EXISTS indexed_at timestamptz;

CREATE TABLE IF NOT EXISTS public.event_faces (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    event_id uuid NOT NULL,
    file_id text NOT NULL,
    file_name text NOT NULL,
    download_url text,
    thumbnail_url text,
    encoding vector(128) NOT NULL,
    FOREIGN KEY (tenant_id, event_id) REFERENCES public.events (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_event_faces_tenant_event
    ON public.event_faces (tenant_id, event_id);
CREATE INDEX IF NOT EXISTS idx_event_faces_tenant_event_file
    ON public.event_faces (tenant_id, event_id, file_id);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'lakebase_vector') THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_event_faces_encoding_ann ON public.event_faces USING lakebase_ann (encoding vector_l2_ops)';
    END IF;
END $$;

ALTER TABLE public.event_faces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_faces FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON public.event_faces;
CREATE POLICY tenant_isolation ON public.event_faces
    USING (tenant_id = public.current_tenant_id())
    WITH CHECK (tenant_id = public.current_tenant_id());

CREATE OR REPLACE FUNCTION public.list_public_hub_clients()
RETURNS TABLE (
    tenant_id uuid,
    name text,
    slug text,
    primary_hostname text,
    theme_key text,
    tagline text,
    instagram_url text,
    palette text,
    colors jsonb,
    theme_version integer,
    has_logo boolean,
    published_event_count bigint,
    recent_events jsonb
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog SET row_security = off AS $$
    SELECT
        t.id AS tenant_id,
        t.name,
        t.slug,
        (
            SELECT d.hostname
            FROM public.tenant_domains d
            WHERE d.tenant_id = t.id
            ORDER BY CASE WHEN d.hostname LIKE '%.localhost' THEN 1 ELSE 0 END, d.hostname
            LIMIT 1
        ) AS primary_hostname,
        COALESCE(b.theme_key, 'custom') AS theme_key,
        b.tagline,
        b.instagram_url,
        b.palette,
        COALESCE(b.colors, '{}'::jsonb) AS colors,
        COALESCE(b.theme_version, 1) AS theme_version,
        (b.logo_png IS NOT NULL) AS has_logo,
        (
            SELECT count(*)
            FROM public.events e
            WHERE e.tenant_id = t.id AND e.status = 'published'
        ) AS published_event_count,
        COALESCE(
            (
                SELECT jsonb_agg(ev ORDER BY ev->>'indexed_at' DESC NULLS LAST, ev->>'created_at' DESC)
                FROM (
                    SELECT jsonb_build_object(
                        'id', e.id::text,
                        'name', e.name,
                        'slug', e.slug,
                        'description', e.description,
                        'photo_count', e.photo_count,
                        'faces_count', e.faces_count,
                        'index_status', e.index_status,
                        'indexed_at', e.indexed_at,
                        'created_at', e.created_at
                    ) AS ev
                    FROM public.events e
                    WHERE e.tenant_id = t.id AND e.status = 'published'
                    ORDER BY e.indexed_at DESC NULLS LAST, e.created_at DESC
                    LIMIT 6
                ) sub
            ),
            '[]'::jsonb
        ) AS recent_events
    FROM public.tenants t
    LEFT JOIN public.tenant_branding b ON b.tenant_id = t.id
    WHERE t.status = 'active'
    ORDER BY
        CASE t.slug WHEN 'siqui' THEN 0 WHEN 'anyclub' THEN 1 WHEN 'apogee' THEN 2 ELSE 10 END,
        t.created_at ASC
$$;

REVOKE ALL ON FUNCTION public.list_public_hub_clients() FROM PUBLIC;
```

Update `apps/backend/app/db/provision_context.py` so the runtime role gets exact scoped grants for `events` (`INSERT`, `UPDATE`, `DELETE` on allowed columns/rows under RLS), `tenant_branding` (`theme_key`, `tagline`, `instagram_url`), `event_faces` (`SELECT, INSERT, UPDATE, DELETE` under RLS), and `EXECUTE ON FUNCTION public.list_public_hub_clients()`.

Update `apps/backend/app/db/provision_tenant.py` to support `--theme-key`, `--tagline`, `--instagram-url`, and `--owner-password` (when passed, hashes via `hash_password`, upserts user in `users` by `lower(email)`, and inserts/upgrades `tenant_memberships` `'owner'` so the owner can immediately log in via email/password AND still claim/link Google login).

Create `apps/backend/scripts/seed_initial_clients.py` to idempotently provision Siqui, AnyClub, and Apogee (`*.localhost` + optional `APP_BASE_DOMAIN` hostnames) and migrate `folders` + `faces` (`16.10.2026 - siqui`, 792 photos, 2,346 faces) into Siqui's published event in `events` + `event_faces`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/backend && venv/bin/python -m pytest tests/test_password_service.py tests/test_branding.py -v`
Expected: PASS (all branding WCAG AA contrast checks + password tests pass)

- [ ] **Step 5: Commit**

```bash
git add apps/backend/app/db/migrations/006_client_hub_and_pgvector_events.sql apps/backend/app/services/password_service.py apps/backend/app/services/branding.py apps/backend/app/db/provision_context.py apps/backend/app/db/provision_tenant.py apps/backend/scripts/seed_initial_clients.py apps/backend/app/db/README.md apps/backend/app/services/README.md apps/backend/scripts/README.md apps/backend/tests/test_password_service.py
git commit -m "feat(db): add pgvector event faces migration, password auth, brand palettes and client seeding"
```

---

### Task 3: Backend — Hybrid Auth, Business Hub API, Public Event Search & Authenticated Drive Indexing

**Files:**
- Create: `apps/backend/app/services/event_face_store.py`
- Create: `apps/backend/app/api/hub.py`
- Create: `apps/backend/app/api/public_events.py`
- Create: `apps/backend/app/workers/event_drive_tasks.py`
- Modify: `apps/backend/app/api/tenant_context.py`
- Modify: `apps/backend/app/api/app_session.py`
- Modify: `apps/backend/app/api/tenant_admin.py`
- Modify: `apps/backend/app/api/endpoints.py`
- Modify: `apps/backend/app/core/celery_app.py`
- Modify: `apps/backend/app/main.py`
- Modify: `apps/backend/app/api/README.md`, `apps/backend/app/workers/README.md`, `apps/backend/app/services/README.md`
- Test: `apps/backend/tests/test_hub_and_public_events.py`

**Interfaces:**
- Consumes: `settings`, `tenant_session`, `verify_password`, `PALETTES`, `logo_token`, `get_face_encodings`, `image_cache_service`, `list_drive_files`, `list_public_drive_folder`, `extract_folder_id`.
- Produces HTTP routes under `/api/v1`:
  - `GET /api/v1/hub/clients` (Hub host only; returns 404 on tenant subdomains)
  - `GET /api/v1/tenant/context` (returns `name`, `slug`, `theme_key`, `tagline`, `instagram_url`, `hub_url`, `branding`)
  - `POST /api/v1/session/password` (`{email, password}` -> sets host-scoped session + CSRF cookies)
  - `GET /api/v1/session` (returns `{authenticated, user_id, email, display_name, role}`)
  - `GET /api/v1/public/events` & `GET /api/v1/public/events/{slug_or_id}` (published only, zero login)
  - `POST /api/v1/public/events/{event_id}/search` (published only, zero login, pgvector `<->`)
  - `GET /api/v1/public/events/{event_id}/images/{file_id}` (published only, verifies file ownership in event)
  - `DELETE /api/v1/admin/events/{event_id}` (owner/admin + CSRF + Origin)
  - `POST /api/v1/admin/events/{event_id}/drive` (owner/admin + CSRF + Origin; queues Celery `events.index_drive_file`)
  - `POST /api/v1/folders/index` locked with HTTP 403 to enforce client-only Drive creation.

- [ ] **Step 1: Write failing backend API tests in `apps/backend/tests/test_hub_and_public_events.py`**

```python
from types import SimpleNamespace
from uuid import uuid4
from fastapi.testclient import TestClient

from app.main import app


def test_legacy_unauthenticated_folder_index_is_forbidden():
    client = TestClient(app)
    response = client.post("/api/v1/folders/index", json={"drive_link": "https://drive.google.com/drive/folders/abc123456789"})
    assert response.status_code == 403


def test_hub_clients_rejects_tenant_subdomain():
    client = TestClient(app)
    response = client.get("/api/v1/hub/clients", headers={"Host": "siqui.localhost:3000"})
    assert response.status_code == 404


def test_hub_clients_returns_formatted_clients_on_hub_host(monkeypatch):
    tid = uuid4()
    eid = uuid4()
    sample_row = (
        tid,
        "Siqui",
        "siqui",
        "siqui.localhost",
        "siqui",
        "Se nao for quebrar, fica em casa!",
        "https://www.instagram.com/_siqui/",
        "siqui",
        {"primary": "#c83f0f", "background": "#fcf9f2"},
        1,
        False,
        1,
        [
            {
                "id": str(eid),
                "name": "16.10.2026 - siqui",
                "slug": "16-10-2026-siqui",
                "description": None,
                "photo_count": 792,
                "faces_count": 2346,
                "index_status": "ready",
                "indexed_at": "2026-11-13T12:06:40+00:00",
            }
        ],
    )
    monkeypatch.setattr("app.api.hub.fetch_hub_client_rows", lambda: [sample_row])
    client = TestClient(app)
    response = client.get("/api/v1/hub/clients", headers={"Host": "localhost:3000"})
    assert response.status_code == 200
    payload = response.json()
    assert len(payload["clients"]) == 1
    item = payload["clients"][0]
    assert item["slug"] == "siqui"
    assert item["url"] == "http://siqui.localhost:3000"
    assert item["recent_events"][0]["url"] == "http://siqui.localhost:3000/eventos/16-10-2026-siqui"
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/backend && venv/bin/python -m pytest tests/test_hub_and_public_events.py -v`
Expected: FAIL with `404` / missing `app.api.hub`

- [ ] **Step 3: Implement `event_face_store.py`, `event_drive_tasks.py`, `hub.py`, `public_events.py`, and update `tenant_context.py`, `app_session.py`, `tenant_admin.py`, `endpoints.py`, `celery_app.py`, `main.py`**

Key details:
- `app_session.py`:
  - Cookie names depend on `settings.SESSION_COOKIE_SECURE`: when `True`, `__Host-fm_session`, `__Host-fm_login`, `__Host-fm_csrf` with `secure=True` and strict `https://{host}` Origin check; when `False` (local `*.localhost` HTTP dev), `fm_session`, `fm_login`, `fm_csrf` with `secure=False` and strict `http://{host}` or `https://{host}` Origin check. Still `httponly=True` on session, `samesite='lax'` (or `'strict'`), and CSRF token required on every mutation.
  - `POST /api/v1/session/password` checks `Origin`, looks up user by `lower(email)` in `users`, verifies `password_hash` via `verify_password`, verifies `tenant_memberships` for `(tid, user_id)` with `role IN ('owner', 'admin')`, creates `app_sessions` row, and sets session + CSRF cookies.
- `event_face_store.py`:
  - Uses `vector_to_pg_literal` and `compute_confidence` from `postgres_embedding_store.py`.
  - Runs every query inside `tenant_session(settings.DATABASE_URL, tenant_id)` so PostgreSQL RLS enforces isolation at the DB level.
  - Methods: `reset_event_faces`, `save_event_face_encodings`, `update_event_index_status`, `search_event_faces`, `get_event_file_meta`.
- `event_drive_tasks.py`:
  - Celery task `events.index_drive_file(tenant_id, event_id, file_id, file_name, access_token=None, download_url=None, thumbnail_url=None)` downloads image via `download_file`, caches thumbnail via `image_cache_service`, runs `get_face_encodings`, writes via `event_face_store.save_event_face_encodings`, updates Redis counter `event_remaining:{event_id}`, and sets `index_status='ready'` on completion.
- `public_events.py`:
  - Resolves `tenant_id` strictly from `Host` (`tenant_id_for_host`).
  - Only reads/searches/serves events where `status = 'published'`.
  - Image endpoint checks `event_face_store.get_event_file_meta(tenant_id, event_id, file_id)` (404 if not belonging to that published event!), serves cached `thumb`/`preview` or streams full Drive image.
- `tenant_admin.py`:
  - `EVENT_COLUMNS` includes `drive_folder_id, photo_count, faces_count, index_status, indexed_at`.
  - `DELETE /api/v1/admin/events/{event_id}` removes the event under RLS (cascading `event_faces`).
  - `POST /api/v1/admin/events/{event_id}/drive` validates Drive link, lists public or OAuth files, updates `events`, resets `event_faces`, sets Redis progress keys, and dispatches `events.index_drive_file.delay(...)`.
  - `PUT /api/v1/admin/branding` supports updating `palette`, `tagline`, and `instagram_url`.
- `endpoints.py`:
  - `POST /api/v1/folders/index` raises `HTTPException(status_code=403, detail="Client authentication required. Use /api/v1/admin/events/{event_id}/drive.")`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/backend && venv/bin/python -m pytest tests/test_hub_and_public_events.py tests/test_password_service.py tests/test_branding.py tests/core/test_config_hub.py -v`
Expected: PASS (all tests green)

- [ ] **Step 5: Commit**

```bash
git add apps/backend/app/ apps/backend/tests/test_hub_and_public_events.py
git commit -m "feat(api): add hub listing, password login, public pgvector event search and client drive indexing"
```

---

### Task 4: Frontend — Host Detection, Extended Tenant API Client & Brand Theme Registry

**Files:**
- Modify: `apps/frontend/vite.config.ts`
- Create: `apps/frontend/src/lib/host.ts`
- Modify: `apps/frontend/src/lib/tenant-api.ts`
- Modify: `apps/frontend/src/lib/README.md`
- Create: `apps/frontend/src/themes/types.ts`
- Create: `apps/frontend/src/themes/registry.ts`
- Create: `apps/frontend/src/themes/brand-marks.tsx`
- Create: `apps/frontend/src/themes/README.md`
- Modify: `apps/frontend/tests/tenant-api.test.mjs`

**Interfaces:**
- Produces in `src/lib/host.ts`:
  - `isHubHostname(hostname?: string): boolean`
  - `resolveHubUrl(locationObj?: Location): string`
- Produces in `src/lib/tenant-api.ts`:
  - `HubClient`, `HubEventSummary`, `PublicEvent`, `PublicEventSearchResponse`, `SessionInfo`
  - `getHubClients()`, `loginWithPassword(email, password)`, `listPublicEvents()`, `getPublicEvent(slugOrId)`, `searchPublicEventFaces(eventId, targetFace)`, `getPublicEventImageUrl(eventId, fileId, variant?, download?)`, `deleteAdminEvent(id)`, `indexAdminEventDrive(id, driveLink, accessToken?)`
  - Preserves all existing exported functions & CSRF behavior (reading `__Host-fm_csrf` or `fm_csrf`).
- Produces in `src/themes/registry.ts`:
  - `resolveClientTheme(tenant: Tenant | null): ClientThemeConfig` with complete configs for `siqui`, `anyclub`, `apogee`, and `custom`.

- [ ] **Step 1: Extend `apps/frontend/tests/tenant-api.test.mjs` with failing tests for Hub, Password Login, Public Events, Drive Indexing and `fm_csrf`**

Add test cases verifying:
- `getHubClients()` calls `/api/v1/hub/clients`
- `loginWithPassword(email, password)` POSTs JSON to `/api/v1/session/password`
- `listPublicEvents()` calls `/api/v1/public/events`
- `searchPublicEventFaces(eventId, base64)` POSTs to `/api/v1/public/events/{id}/search` without requiring CSRF/session
- `getPublicEventImageUrl(eventId, fileId, 'thumb')` builds `/api/v1/public/events/{id}/images/{fileId}?size=thumb`
- `deleteAdminEvent(id)` and `indexAdminEventDrive(id, link)` send CSRF header from either `__Host-fm_csrf` or `fm_csrf`

- [ ] **Step 2: Run frontend tests to verify new assertions fail**

Run: `cd apps/frontend && npm test`
Expected: FAIL (`api.getHubClients is not a function`)

- [ ] **Step 3: Implement `vite.config.ts`, `src/lib/host.ts`, `src/lib/tenant-api.ts`, and `src/themes/*`**

Ensure `vite.config.ts` includes `allowedHosts: [".localhost", "localhost", "127.0.0.1", ...(process.env.FACE_MATCH_DEV_HOST ? [process.env.FACE_MATCH_DEV_HOST] : [])]` and proxy `/api` with `changeOrigin: false` so `Host: siqui.localhost:3000` is forwarded intact to FastAPI.

Ensure `src/themes/registry.ts` defines:
- `siqui`: exact existing Siqui palette (`#FCF9F2`, `#211E1D`, `#E6511A`, `#F7B519`, `#BA78D3`, `#6D238E`, `#F383AA`, `#82C5B6`), pill corners, `DaisyMark`, `AntigravityParticles`, `WaveHorizon`.
- `anyclub`: sunlit hibiscus palette (`#FAF6F0`, `#1C1917`, `#C61F61`, `#FF6F4A`, `#F5B700`, `#38BDF8`), soft organic corners, `AnyClubMark`, sunrise coastal horizon.
- `apogee`: sharp tech-editorial palette (`#F5F2EB`, `#0B1020`, `#0057FF`, `#0047D1`, `#FFFFFF`), crisp `rounded-xl` corners, `ApogeeMark` (8-point geometric starburst), architectural subtle grid.
- `custom`: reads backend `branding.colors` cleanly.

- [ ] **Step 4: Run frontend tests and TypeScript check**

Run: `cd apps/frontend && npm test && npx tsc --noEmit`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/frontend/vite.config.ts apps/frontend/src/lib/ apps/frontend/src/themes/ apps/frontend/tests/tenant-api.test.mjs
git commit -m "feat(frontend): add host routing helper, multi-tenant APIs and brand theme registry"
```

---

### Task 5: Frontend — Face Match Business Hub (`/` on Root Domain)

**Files:**
- Create: `apps/frontend/src/app/hub/page.tsx`
- Create: `apps/frontend/src/app/hub/README.md`
- Create: `apps/frontend/src/app/hub/components/hub-header.tsx`
- Create: `apps/frontend/src/app/hub/components/hub-hero.tsx`
- Create: `apps/frontend/src/app/hub/components/client-showcase-grid.tsx`
- Create: `apps/frontend/src/app/hub/components/recent-events-strip.tsx`
- Create: `apps/frontend/src/app/hub/components/README.md`

**Interfaces:**
- Consumes: `getHubClients`, `HubClient`, `FaceMatchMark`, `ClientBrandMark`, `resolveThemeByKey`.
- Produces: default export `HubPage` rendered on root `HUB_HOSTS`.

- [ ] **Step 1: Build modular Hub components in Face Match's own clean neutral editorial aesthetic**
  - Surface system: `#F8F9FA` background, `#FFFFFF` elevated cards, `#0F1115` ink, `#5A6070` muted text, `#E4E7EE` hairlines, `#0D9488` emerald live/active status accent.
  - `HubHeader`: single-line ≤64px nav with `FaceMatchMark`, wordmark **Face Match**, anchors `Clientes` and `Eventos`.
  - `HubHero`: concise above-the-fold headline + 1-line subtitle + real-time client/event search input.
  - `ClientShowcaseGrid`: 3-column responsive grid showing **Siqui**, **AnyClub**, and **Apogee** cards — each displays its authentic brand signature strip, mark, `@instagram`, tagline, published event count, and direct link to its subdomain (`client.url`).
  - `RecentEventsStrip`: direct links to published events across clients (e.g. `16.10.2026 - siqui · 792 fotos`) opening `event.url` on that client's subdomain.
  - Full loading skeleton, empty filter state, and retryable error state.

- [ ] **Step 2: Verify build**

Run: `cd apps/frontend && npm run build`
Expected: Build succeeds cleanly.

- [ ] **Step 3: Commit**

```bash
git add apps/frontend/src/app/hub/
git commit -m "feat(frontend): build Face Match business hub for navigating clients and events"
```

---

### Task 6: Frontend — Branded Client Event Hub (`/` and `/eventos/:eventSlug` on Client Subdomain)

**Files:**
- Create: `apps/frontend/src/app/client/page.tsx`
- Create: `apps/frontend/src/app/client/README.md`
- Create: `apps/frontend/src/app/client/components/client-shell.tsx`
- Create: `apps/frontend/src/app/client/components/client-hero.tsx`
- Create: `apps/frontend/src/app/client/components/event-selector.tsx`
- Create: `apps/frontend/src/app/client/components/README.md`
- Modify: `apps/frontend/src/app/components/search-results-grid.tsx`
- Modify: `apps/frontend/src/app/components/search-results-panel.tsx`
- Modify: `apps/frontend/src/app/components/selfie-uploader.tsx`
- Modify: `apps/frontend/src/app/components/image-detail-modal.tsx`
- Modify: `apps/frontend/src/app/components/README.md`

**Interfaces:**
- Consumes: `getTenant`, `listPublicEvents`, `searchPublicEventFaces`, `getPublicEventImageUrl`, `resolveClientTheme`, `resolveHubUrl`.
- Produces: default export `ClientHubPage` for `/` and `/eventos/:eventSlug` on client subdomains.
- Updates `SearchResultsGrid`, `SearchResultsPanel`, `ImageDetailModal` to accept optional `imageUrlBuilder?: (fileId: string, variant?: DriveImageVariant, download?: boolean) => string` and `theme?: ClientThemeConfig` (defaulting to Siqui tokens so backwards compatibility stays intact).

- [ ] **Step 1: Adapt shared search studio components (`SearchResultsGrid`, `SearchResultsPanel`, `SelfieUploader`, `ImageDetailModal`) for theme tokens and event image URLs (zero comments)**

- [ ] **Step 2: Build `ClientShell`, `ClientHero`, `EventSelector`, and `ClientHubPage`**
  - Zero login required for end users.
  - Siqui renders the preserved Siqui visual identity (`#FCF9F2`, `AntigravityParticles`, `SquiggleUnderline`, `DaisyMark`, `WaveHorizon`).
  - AnyClub renders its sunlit hibiscus identity (`#FAF6F0`, `#C61F61` + sunrise coral/gold accent, `AnyClubMark`).
  - Apogee renders its crisp tech-editorial identity (`#F5F2EB`, `#0057FF` + `#0B1020`, `ApogeeMark` starburst, mono event metadata).
  - Header shows client logo/mark, Instagram link, subtle `"Voltar ao Hub"` link (`hub_url` / `resolveHubUrl()`), and `"Área do cliente"` button pointing to `/painel`.
  - When a client has 0 published events (AnyClub/Apogee before Drive upload), renders an intentional brand-styled empty state inviting visitors to check back soon and linking organizers to `/painel`.
  - When URL is `/eventos/:eventSlug`, automatically selects that event if published.

- [ ] **Step 3: Verify build**

Run: `cd apps/frontend && npm run build`
Expected: Build succeeds cleanly.

- [ ] **Step 4: Commit**

```bash
git add apps/frontend/src/app/client/ apps/frontend/src/app/components/
git commit -m "feat(frontend): add branded public client event hub with zero-login face search"
```

---

### Task 7: Frontend — Client Control Panel (`/painel` & `/manage`) and Host-Aware Router

**Files:**
- Create: `apps/frontend/src/app/client/panel/page.tsx`
- Create: `apps/frontend/src/app/client/panel/README.md`
- Create: `apps/frontend/src/app/client/panel/components/client-login-card.tsx`
- Create: `apps/frontend/src/app/client/panel/components/event-drive-manager.tsx`
- Create: `apps/frontend/src/app/client/panel/components/branding-settings-card.tsx`
- Create: `apps/frontend/src/app/client/panel/components/README.md`
- Modify: `apps/frontend/src/main.tsx`
- Modify: `apps/frontend/src/app/README.md`, `apps/frontend/src/README.md`

**Interfaces:**
- Consumes: `getTenant`, `getSession`, `getAdminAccess`, `loginWithPassword`, `createChallenge`, `loginWithGoogle`, `logout`, `listAdminEvents`, `createAdminEvent`, `updateAdminEvent`, `deleteAdminEvent`, `setAdminEventStatus`, `indexAdminEventDrive`, `getAdminBranding`, `updateAdminBranding`, `uploadAdminLogo`, `deleteAdminLogo`, `useAuth` (optional Google Drive OAuth for private folders).
- Produces: default export `ClientPanelPage`, and host-aware router in `apps/frontend/src/main.tsx`.

- [ ] **Step 1: Build `ClientLoginCard`, `EventDriveManager`, `BrandingSettingsCard`, and `ClientPanelPage`**
  - `ClientLoginCard`: Email + Password form (`label` above input, inline errors, WCAG AA contrast) AND Google Sign-In section (when `VITE_GOOGLE_CLIENT_ID` is configured) inside a branded card.
  - `EventDriveManager`:
    - Stats bar (Total de eventos, Publicados, Fotos indexadas, Rostos).
    - Create / Edit Event form (name, auto-slug, description, optional Google Drive folder URL to index right upon creation).
    - Event cards/list showing status badge (`Rascunho`, `Publicado`, `Encerrado`), Drive indexing badge (`Aguardando Drive`, `Indexando...`, `Pronto`, `Erro`), photo/face counts, inline Drive link indexer (with optional `"Conectar Google Drive"` OAuth toggle for private folders), auto-polling every 4s while any event is `indexing`, Copy Public Link button, Publish/Unpublish/Close/Edit/Delete actions.
  - `BrandingSettingsCard`: Palette picker (including `siqui`, `anyclub`, `apogee`), tagline, Instagram URL, logo upload/delete, and live preview.

- [ ] **Step 2: Wire host-aware routing in `apps/frontend/src/main.tsx`**
  - If `isHubHostname()` is true:
    - `/` → `<HubPage />`
    - `*` → `<Navigate to="/" replace />`
  - If `isHubHostname()` is false (client subdomain):
    - `/` → `<ClientHubPage />`
    - `/eventos/:eventSlug` → `<ClientHubPage />`
    - `/painel` and `/manage` → `<ClientPanelPage />`
    - `/admin` → `<Navigate to="/painel" replace />`
    - `/auth/callback` → `<AuthCallbackPage />`
    - `*` → `<Navigate to="/" replace />`

- [ ] **Step 3: Run frontend tests and production build**

Run: `cd apps/frontend && npm test && npm run build`
Expected: All tests pass and Vite production bundle builds cleanly.

- [ ] **Step 4: Commit**

```bash
git add apps/frontend/src/app/client/panel/ apps/frontend/src/main.tsx apps/frontend/src/app/README.md apps/frontend/src/README.md
git commit -m "feat(frontend): add dual-auth client control panel and host-aware subdomain routing"
```

---

### Task 8: Neon Database Rollout, Client Seeding & End-to-End Verification

**Files:**
- Modify: `README.md`
- Runtime config (untracked): `apps/backend/.env.local`, `apps/frontend/.env.local`

- [ ] **Step 1: Provision non-privileged `app_runtime` role on Neon `Face-match` (`neondb`) and run migrations `001`–`006`**

Run using owner URL from `.env.local` (never commit credentials):
1. Create `app_runtime` role without `SUPERUSER` or `BYPASSRLS` (via Neon MCP `create_postgres_role` or SQL).
2. `cd apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m app.db.migrate`
3. `cd apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m app.db.provision_context app_runtime`
4. `cd apps/backend && DATABASE_URL="$OWNER_URL" venv/bin/python -m scripts.seed_initial_clients`
5. Verify row counts in `tenants` (3: `siqui`, `anyclub`, `apogee`), `tenant_domains`, `events` (Siqui event `16.10.2026 - siqui` published), and `event_faces` (2,346 faces for 716 unique files / 792 photos).

- [ ] **Step 2: Configure local runtime env (`apps/backend/.env.local` and `apps/frontend/.env.local`)**
  - Point `DATABASE_URL` in `apps/backend/.env.local` to the `app_runtime` role URL.
  - Set `APP_BASE_DOMAIN=localhost`, `HUB_HOSTS=["localhost","127.0.0.1"]`, `SESSION_COOKIE_SECURE=false` for local HTTP `*.localhost` testing.

- [ ] **Step 3: Run complete automated test suites**

Run:
```bash
cd apps/backend && venv/bin/python -m pytest tests/test_branding.py tests/test_password_service.py tests/test_hub_and_public_events.py tests/core/test_config_hub.py -v
cd apps/frontend && npm test && npm run build
```
Expected: All backend & frontend tests pass and production build succeeds.

- [ ] **Step 4: Live end-to-end verification in browser across all 4 identities + Control Panel**
  - Start backend (`uvicorn app.main:app --port 8000`) and frontend (`npm run dev`).
  - Inspect in browser:
    1. `http://localhost:3000` — Face Match Hub shows Siqui, AnyClub, Apogee + Siqui's published event.
    2. `http://siqui.localhost:3000` — Siqui visual identity preserved + `16.10.2026 - siqui` selectable with zero login.
    3. `http://anyclub.localhost:3000` — AnyClub visual identity + empty state.
    4. `http://apogee.localhost:3000` — Apogee visual identity + empty state.
    5. `http://siqui.localhost:3000/painel` — Login screen (Email/Password + Google) blocks unauthenticated access and opens event/Drive dashboard after login.

- [ ] **Step 5: Zero-comment & Directory README Audit + Final Commit**
  - Verify no comments exist in any created/modified code file.
  - Verify every created/modified directory contains an updated `README.md`.
  - Update root `README.md` with local multi-tenant subdomain dev instructions.
  - Commit final documentation updates.
