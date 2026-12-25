# Euaki Backend

## Overview
FastAPI + Celery + Redis + PostgreSQL (RLS + `pgvector`) backend for multi-tenant event photography search and authenticated client Google Drive indexing.

## Modules
- `core`: Environment configuration (`Settings`, `HUB_HOSTS`, `APP_BASE_DOMAIN`, `SESSION_COOKIE_SECURE`, `DB_POOL_*`) and Celery application setup.
- `db`: SQL migrations (`001`–`007`), per-process capped connection pool (`pool`), `tenant_session` RLS wrapper, runtime privilege provisioning (`provision_context`), startup runtime-role check (`runtime_role`), and operator CLI (`provision_tenant`).
- `services`: Password hashing (`password_service`), RLS `pgvector` event face store (`event_face_store`), durable import store (`drive_index_store`), Google Drive integration (`drive_service`), face encoding (`ai_service`), image thumbnail cache (`image_cache_service`), and WCAG-checked branding palettes/logo processor (`branding`).
- `workers`: Celery background tasks (`event_drive_tasks`).
- `api`: HTTP routers (`hub`, `tenant_context`, `public_events`, `app_session`, `tenant_admin`, `auth`).
- `schemas`: Pydantic request/response models.

## Usage
Run the server: `uvicorn app.main:app --reload`
Run a worker and scheduler: `celery -A app.core.celery_app worker --loglevel=info --beat --schedule /tmp/facematch-celerybeat-schedule`

When FRONTEND_DIST is configured, main.py also serves the built client routes, including the landing at `/` and directory at `/app`, and static files.
