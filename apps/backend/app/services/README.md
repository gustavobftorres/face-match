# services

## Purpose
Business logic for Google Drive integration, facial embeddings, password hashing, tenant branding, and RLS-scoped `pgvector` event face storage.

## Files

### `drive_service.py`
Extracts folder IDs from Google Drive URLs or bare IDs, lists images via OAuth Drive API v3 when `access_token` is supplied, parses public embedded Google Drive folder views when `access_token` is omitted, and streams single files into memory (`download_drive_file`) for indexing.

### `ai_service.py`
Handles image decoding and face recognition using `face_recognition` and `dlib`.
- `get_face_encodings(image_content: bytes) -> list`: Extracts 128-d face encodings.

### `password_service.py`
Stdlib `scrypt` password hashing (`hash_password`) and constant-time verification (`verify_password`) for client control panel email/password login.

### `event_face_store.py`
Tenant-scoped (`tenant_session` + PostgreSQL RLS) `pgvector` repository for `public.event_faces` and `public.events` indexing metadata:
- `reset_event_faces(tenant_id, event_id)`: Clears indexed embeddings before re-indexing an event.
- `save_event_face_encodings(...)`: Idempotently stores 128-d vectors per `(tenant_id, event_id, file_id)` and keeps `events.faces_count` synchronized.
- `update_event_index_status(...)`: Updates `events.index_status`, `photo_count`, and `indexed_at`.
- `get_published_event_search_info(tenant_id, event_id)`: Returns `(photo_count, drive_access_token)` of a published event (or `None`); the search route calls it through `run_in_threadpool`.
- `search_event_faces(tenant_id, event_id, target_encoding, tolerance)`: Runs L2 `<->` similarity search scoped strictly to a published event under tenant RLS.
- `get_event_file_meta(tenant_id, event_id, file_id)`: Confirms a `file_id` belongs to a published event before streaming/serving Drive images.
- `vector_to_pg_literal` / `compute_confidence`: pgvector literal encoding and distance-to-confidence scoring shared by search.

### `image_cache_service.py`
Disk-backed async thumbnail cache and connection-pooled Drive image fetcher:
- `get_or_fetch_variant`: Serves `thumb` (`480px`) or `preview` (`1080px`) JPEG variants from disk (`THUMBNAIL_CACHE_DIR`) or fetches/resizes atomically on cache miss with per-file in-flight locks.
- `cache_thumbnail_from_bytes`: Generates and persists local `thumb` JPEG files directly during Celery event Drive indexing.
- `prewarm_variants`: Concurrently warms cached thumbnails for matched search results in background tasks.

### `branding.py`
Predefined WCAG-AA-verified tenant palettes (`violet`, `ocean`, `forest`, `sunset`, `graphite`, `siqui`, `anyclub`, `apogee`), `THEME_KEYS`, `logo_token`, and `process_logo` (metadata-free bounded raster PNG re-encoder).

### `brand_palette.py`
Custom tenant colors: `normalize_colors` (exact six keys, lowercase `#rrggbb`, text contrast ≥ 4.5:1 on `background` and `surface`, raises `InvalidColors`) and `suggest_palette` (hue-bucketed extraction of the logo's saturated colors; picks the most saturated readable hue as `primary`, the most vivid other hue as `accent`, the darkest remaining as `secondary`, darkens buttons until white text reaches 4.5:1, and tints `background`/`text` from the primary hue; monochrome logos fall back to a neutral palette).
