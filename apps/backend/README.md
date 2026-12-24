---
title: Drive Face Match Backend
emoji: 🚀
colorFrom: blue
colorTo: indigo
sdk: docker
pinned: false
---

# Face Recon Drive Backend

High-performance, concurrent backend service for scanning Google Drive folders and identifying faces using `dlib` and `face_recognition`.

## Architecture
- **FastAPI** — Handles high-concurrency web requests and WebSocket connections.
- **Celery + Redis** — Background worker for CPU-intensive image processing.
- **Google OAuth 2.0** — Secure user authentication and Drive API access without service accounts.

## Local Development (Native)

1. **Install dependencies:**
   ```bash
   python -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   ```

2. **Environment Variables:** Create a `.env` file from the sample config. Needs `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `REDIS_URL`, and `DATABASE_URL` pointing at the provisioned least-privilege runtime role (see `AGENTS.md` section 3); the API and worker refuse to start with an empty URL or a privileged role such as the migration owner.

3. **Start Redis:**
   ```bash
   redis-server
   ```

4. **Start the Celery worker and Beat scheduler:**
   ```bash
   celery -A app.core.celery_app worker --loglevel=info --beat --schedule /tmp/facematch-celerybeat-schedule
   ```

5. **Start the API server:**
   ```bash
   uvicorn app.main:app --reload
   ```

The API entrypoint is `./start.sh`. `UVICORN_TIMEOUT_KEEP_ALIVE` sets Uvicorn's keep-alive timeout in seconds (default 5, Uvicorn's own default); the AWS stack sets 30 so it outlasts CloudFront's origin keep-alive. Start a worker separately to process imports.

## Local Development (Docker)

To run the entire stack (Redis, API, Worker) cleanly inside isolated containers:

```bash
docker compose up --build
```

## Production Deployment

See the [Siqui Cloud Run runbook](README_DEPLOY.md) for the standalone web image, hostname binding, local worker and public acceptance test.

## Documentation
- `API_DOCS.md` — Full API payloads and WebSocket event reference.
- `app/evaluation/README.md` — Offline baseline/candidate evaluation CLI,
  manifest safety rules, and output artifacts.
- Module-specific documentation can be found in `README.md` files inside
  `app/core`, `app/services`, and `app/workers`.


## Face search rollout

Deploy the API, public client and Drive workers together. Older indexes remain compatible. To gain small-face coverage, reindex each event through the authenticated panel after old workers drain. Plan for additional CPU time on images larger than 1000px. The public API accepts a single detected face and returns both primary and review photos in distance order. See ADR-011 and the [offline comparison](app/evaluation/README.md#event-search).

## Drive indexing rollout

1. Pause legacy Drive submissions before switching versions. Let active legacy imports finish where possible, and record any interrupted imports for re-submission. Their earlier reset may already have removed some of their vectors.
2. Stop legacy workers. Apply migrations and rerun `provision_context` using the migration-owner URL. Deploy the run-aware API and workers together.
3. Run one Celery Beat scheduler. `make dev` and the Compose worker enable it by default. The standalone `start_worker.sh` accepts `--beat --schedule /tmp/facematch-celerybeat-schedule` to run both in one instance.
4. Check an existing published album before and during a replacement import. Confirm search and matched-image delivery work, progress reaches the expected counts, and a successful run switches the served gallery. The scheduler rediscovers work after the broker or workers restart. A failed private Drive file may require reconnecting Google Drive before using the panel's retry control.
5. During a rollback, keep Drive submissions paused and retain the additive schema and last committed gallery. Resume submissions once the run-aware stack is restored.
