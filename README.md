# Euaki

Multi-tenant facial recognition platform for event photography powered by Google Drive, PostgreSQL RLS, and `pgvector`.

Read [AGENTS.md](./AGENTS.md) for all business rules, access policies, visual identity guidelines, and architectural decision records.

## Architecture Overview

- **Business Hub (`http://localhost:3000/app` / root domain):** Euaki navigation hub listing active clients (**Siqui**, **AnyClub**, **Apogee**) and published events.
- **Client Event Hubs (`http://siqui.localhost:3000`, `http://anyclub.localhost:3000`, `http://apogee.localhost:3000`):** Each client renders its own visual identity and published events. **End users search their photos by selfie with zero login required.**
- **Client Control Panel (`/painel` or `/manage` on each client subdomain):** Protected by client authentication (**Email/Password** or **Google Sign-In**) to create/edit/publish/delete events, index Google Drive folders (public links directly, or private folders via optional Drive OAuth), and customize branding.

## Structure

```text
face-match/
├── AGENTS.md        # Business rules, ADRs, client catalog & governance
├── apps/
│   ├── backend/     # FastAPI + Celery + Redis + PostgreSQL RLS & pgvector
│   └── frontend/    # React 19 + Vite 6 + Tailwind v4 (host-aware multi-tenant UI)
├── docs/            # Calibration docs and implementation plans
└── Makefile
```

## Local Development

### 1. Environment Variables
Copy `.env.example`, `apps/backend/.env.example`, and `apps/frontend/.env.example` into their respective `.env.local` files:
- Point `apps/backend/.env.local`'s `DATABASE_URL` to a least-privilege PostgreSQL runtime role (no `SUPERUSER`, `BYPASSRLS` or `CREATEROLE`, not the owner of the database, schema `public` or tables, created with SQL as described in `AGENTS.md` section 3); the API and worker refuse to start otherwise. Keep the owner URL in `DATABASE_ADMIN_URL`.
- Keep `SESSION_COOKIE_SECURE=false` only in local HTTP `*.localhost` development (`true` in production HTTPS).
- Set `HUB_HOSTS=["localhost","127.0.0.1"]` and `APP_BASE_DOMAIN=localhost`.

### 2. Database Setup (Owner Role)
```bash
cd apps/backend
DATABASE_URL=<owner-url> venv/bin/python -m app.db.migrate
DATABASE_URL=<owner-url> venv/bin/python -m app.db.provision_context app_runtime
DATABASE_ADMIN_URL=<owner-url> SEED_OWNER_EMAIL=owner@example.com SEED_OWNER_PASSWORD=<password> venv/bin/python -m scripts.seed_initial_clients
```

### 3. Run Locally
```bash
make dev
```
- Landing → `http://localhost:3000`
- Business Hub → `http://localhost:3000/app`
- Siqui → `http://siqui.localhost:3000` (Panel: `/painel`)
- AnyClub → `http://anyclub.localhost:3000` (Panel: `/painel`)
- Apogee → `http://apogee.localhost:3000` (Panel: `/painel`)
- Backend API → `http://localhost:8000`
