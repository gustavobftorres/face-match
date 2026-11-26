# Face Match Backend

## Overview
FastAPI + Celery + Redis + PostgreSQL (RLS + `pgvector`) backend for multi-tenant event photography search and authenticated client Google Drive indexing.

## Modules
- `core`: Environment configuration (`Settings`, `HUB_HOSTS`, `APP_BASE_DOMAIN`, `SESSION_COOKIE_SECURE`) and Celery application setup.
- `db`: SQL migrations (`001`–`006`), `tenant_session` RLS wrapper, runtime privilege provisioning (`provision_context`), and operator CLI (`provision_tenant`).
- `services`: Password hashing (`password_service`), RLS `pgvector` event face store (`event_face_store`), Google Drive integration (`drive_service`), face encoding (`ai_service`), image thumbnail cache (`image_cache_service`), and WCAG-checked branding palettes/logo processor (`branding`).
- `workers`: Celery background tasks (`event_drive_tasks`, `gallery_tasks`, `tasks`).
- `api`: HTTP routers (`hub`, `tenant_context`, `public_events`, `app_session`, `tenant_admin`, `event_gallery`, `auth`, `endpoints`).
- `schemas`: Pydantic request/response models.

## Usage
Run the server: `uvicorn app.main:app --reload`
Run the worker: `celery -A app.core.celery_app worker --loglevel=info`
