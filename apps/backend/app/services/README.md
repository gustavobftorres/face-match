# services

## Purpose
Business logic for Google Drive integration, facial embeddings, password hashing, tenant branding, and RLS-scoped `pgvector` event face storage.

## Files

### `drive_service.py`
Extracts folder IDs from Google Drive URLs or bare IDs, lists images via OAuth Drive API v3 when `access_token` is supplied, parses public embedded Google Drive folder views when `access_token` is omitted, and streams single files into memory (`download_drive_file`) for indexing.

### `ai_service.py`
Historical single-scale dlib encoder used by the offline baseline and calibration tools.
- `encode_image_faces` extracts 128-dimensional embeddings and raises decoding or detector errors so a worker can distinguish failure from a valid no-face result.
- `get_face_encodings` preserves the original offline behavior of mapping errors to empty results.

### `event_recognition.py`
The public API calls `encode_selfie` for a single 128-D descriptor, retrying with HOG upsampling on a detection miss. A malformed image, no face or multiple detections raise `InvalidSelfie`. The Drive worker calls `encode_event_photo` to extract all faces at 1000px and recover additional locations at up to 1600px. It decodes once, suppresses overlapping detections across scales and propagates failures to the import run.

### `password_service.py`
Stdlib `scrypt` password hashing (`hash_password`) and constant-time verification (`verify_password`) for client control panel email/password login.

### `event_face_store.py`
Reads tenant-scoped published events and matches from `event_faces`. The search query returns its matches, photo count and Drive credential from the same statement snapshot. `get_event_file_meta` verifies that a file is in the currently served published event before the image route accesses the cache or Google Drive. SQL picks the closest face per file and orders by unrounded distance and file id. The store flags distances at or above the ADR-011 primary cut for review. Search and download counters are best-effort: `record_event_counters` updates them inside a savepoint with a transaction-local `lock_timeout` (`EVENT_COUNTER_LOCK_TIMEOUT_MS`) and skips the increment when the event row stays locked, so a Drive import promotion holding the exclusive event lock never blocks public search or image delivery.

### `drive_index_store.py`
Persists each import and its deduplicated files. Handles leased work, staged embeddings, per-file outcomes, retries, and atomic promotion to `event_faces`. Drive indexing uses tenant-scoped sessions. File claims take a shared event row lock so workers can claim different files concurrently. Run changes, reservations and file results take the exclusive event row lock. The completion statement updates the outcome, stages all of the file’s embeddings, and checks for remaining files. The final promotion uses the insert row count for the face total.

### `image_cache_service.py`
Disk-backed async thumbnail cache and connection-pooled Drive image fetcher:
- `get_or_fetch_variant`: Serves `thumb` (`480px`) or `preview` (`1080px`) JPEG variants from disk (`THUMBNAIL_CACHE_DIR`) or fetches and resizes on a cache miss. Concurrent requests for the same file and variant share an in-flight fetch. Cache writes are atomic.
- `enqueue_prewarm`: Offers matched thumbnails to a process-wide queue with up to 48 pending entries and four active fetches. Prewarming uses a separate HTTP pool with a two-second fetch deadline. A visible cache miss pauses dispatch, takes its queued file directly, and retries failed speculative work with the visible request’s Drive credential. Shutdown cancels outstanding fetches and closes both pools.

### `branding.py`
Predefined WCAG-AA-verified tenant palettes (`violet`, `ocean`, `forest`, `sunset`, `graphite`, `siqui`, `anyclub`, `apogee`), `THEME_KEYS`, `logo_token`, and `process_logo` (metadata-free bounded raster PNG re-encoder).

### `brand_palette.py`
Custom tenant colors: `normalize_colors` (exact six keys, lowercase `#rrggbb`, text contrast ≥ 4.5:1 on `background` and `surface`, raises `InvalidColors`) and `suggest_palette` (hue-bucketed extraction of the logo's saturated colors; picks the most saturated readable hue as `primary`, the most vivid other hue as `accent`, the darkest remaining as `secondary`, darkens buttons until white text reaches 4.5:1, and tints `background`/`text` from the primary hue; monochrome logos fall back to a neutral palette).

### `storage_service.py`
Pluggable media storage (`StorageBackend` protocol with `LocalDiskStorage` default under `LOCAL_STORAGE_DIR` and path-traversal guards), tenant/event key builder (`build_storage_key`), JPEG variant resizing (`render_jpeg_variant`), and server-side Pillow diagonal watermarking (`apply_watermark`).

### `payment_gateway.py`
Progressive bundle normalization (`normalize_bundle_pricing`), order subtotal + platform fee calculation (`calculate_order_pricing`), and pluggable `PaymentGateway` interface with `MockPaymentGateway` for local end-to-end Pix checkout testing.

The Siqui pilot sets PUBLIC_SEARCH_PRIMARY_DISTANCE to 0.50 (exclusive) and PUBLIC_SEARCH_MAX_DISTANCE to 0.55 (inclusive). The server applies the lower of the requested tolerance and its configured maximum. Both thresholds are provisional pending labeled event validation. Other deployments retain the ADR-011 defaults.
