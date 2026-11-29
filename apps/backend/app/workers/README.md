# workers

Celery task definitions for asynchronous Google Drive indexing and face encoding.

## Architecture
- `event_drive_tasks.py` — Multi-tenant `events.index_drive_file` task that downloads Drive images (public or OAuth), writes local `480px` JPEG thumbnails to `image_cache_service`, extracts 128-d face vectors, persists them into RLS-protected `public.event_faces` via `event_face_store`, and tracks deduplicated Redis completion counters (TTL `EVENT_INDEX_TTL`, retrying `RETRYABLE_STATUS_CODES`) (`event_processed:<event_id>` / `event_remaining:<event_id>`) before marking `events.index_status = 'ready'`.
- `gallery_tasks.py` — Legacy preliminary `gallery.index_event` and `gallery.recover_pending` tasks.
- `tasks.py` — Legacy real-time scan tasks (`process_image`, `index_drive_file`).

## Data Flow (Multi-Tenant Event Drive Indexing)

```
POST /api/v1/admin/events/{event_id}/drive (authenticated client)
  -> Celery Queue: events.index_drive_file(tenant_id, event_id, file_id, ...)
  -> drive_service.download_drive_file() [streaming with retries]
  -> image_cache_service.cache_thumbnail_from_bytes()
  -> get_face_encodings() [128-d face vectors]
  -> event_face_store.save_event_face_encodings() [tenant_session + RLS]
  -> Redis atomic counter -> marks events.index_status = 'ready'
```

## Config
Controlled via `app/core/celery_app.py`:
- `worker_max_tasks_per_child=50` — prevents memory growth on large events.
- `worker_prefetch_multiplier=1` — prevents task pile-up in memory.
- `task_acks_late=True` and `task_reject_on_worker_lost=True` — re-queues tasks on crash.
- `task_soft_time_limit=360` / `task_time_limit=420` — enforces bounded execution per image.
