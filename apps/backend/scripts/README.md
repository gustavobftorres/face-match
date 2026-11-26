# scripts

Utility scripts for operational maintenance, client provisioning, and data migrations.

## Files

### `seed_initial_clients.py`
Idempotently provisions the initial multi-tenant clients (**Siqui**, **AnyClub**, and **Apogee**) with their subdomains (`*.localhost` plus `*.<APP_BASE_DOMAIN>` when configured), visual themes (`siqui`, `anyclub`, `apogee`), taglines, and Instagram links, and migrates Siqui's legacy indexed Drive folder (`16.10.2026 - siqui`) and all `public.faces` vectors into a published event in `public.events` and `public.event_faces`.

**Usage:**
```bash
cd apps/backend
DATABASE_ADMIN_URL=<owner-url> SEED_OWNER_EMAIL=owner@example.com SEED_OWNER_PASSWORD=<password> venv/bin/python -m scripts.seed_initial_clients
```

### `migrate_sqlite_to_neon.py`
Idempotently migrates legacy folders and 128-d face embeddings from the local SQLite database (`FACE_MATCH_DB_PATH`) into Neon Postgres (`DATABASE_URL_UNPOOLED` / `DATABASE_URL`).
