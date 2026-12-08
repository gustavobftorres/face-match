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

### Unified Startup (Recommended)
To start both the API and the Worker in a single terminal:
```bash
chmod +x start.sh
./start.sh
```
> [!NOTE]  
> The API accepts Drive imports. A worker and one Beat scheduler must be running for the imports to progress.

## Local Development (Docker)

To run the entire stack (Redis, API, Worker) cleanly inside isolated containers:

```bash
docker compose up --build
```

## Production Deployment

This backend requires system-level C++ libraries (`cmake`, `libopenblas-dev`) for face recognition. Because of this CPU-intensive requirement, standard free tiers like Vercel or Heroku will fail or time out.

### Hugging Face Spaces (Recommended Free Tier)
1. Push this repository to GitHub.
2. Create a new "Space" on [Hugging Face](https://huggingface.co).
3. Select **Docker** as the environment and connect your GitHub repo.
4. Add your Google OAuth keys to the **Variables and Secrets** settings.
5. Hugging Face will automatically read the `Dockerfile`, install the C++ libraries, boot Redis/Celery via `start.sh`, and run the API.

## Documentation
- `API_DOCS.md` — Full API payloads and WebSocket event reference.
- `app/evaluation/README.md` — Offline baseline/candidate evaluation CLI,
  manifest safety rules, and output artifacts.
- Module-specific documentation can be found in `README.md` files inside
  `app/core`, `app/services`, and `app/workers`.


## Drive indexing rollout

1. Pause legacy Drive submissions before switching versions. Let active legacy imports finish where possible, and record any interrupted imports for re-submission. Their earlier reset may already have removed some of their vectors.
2. Stop legacy workers. Apply migrations and rerun `provision_context` using the migration-owner URL. Deploy the run-aware API and workers together.
3. Run one Celery Beat scheduler. `make dev`, Compose and the single-container `start.sh` enable it by default. On additional containers set `CELERY_BEAT_ENABLED=false`, or run a single dedicated `celery -A app.core.celery_app beat` process with the same broker. The standalone `start_worker.sh` accepts `--beat --schedule /tmp/facematch-celerybeat-schedule` to run both in one instance.
4. Check an existing published album before and during a replacement import. Confirm search and matched-image delivery work, progress reaches the expected counts, and a successful run switches the served gallery. The scheduler rediscovers work after the broker or workers restart. A failed private Drive file may require reconnecting Google Drive before using the panel's retry control.
5. During a rollback, keep Drive submissions paused and retain the additive schema and last committed gallery. Resume submissions once the run-aware stack is restored.
