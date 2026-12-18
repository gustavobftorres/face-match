import logging
from datetime import timedelta
from uuid import UUID

import httpx
from billiard.exceptions import SoftTimeLimitExceeded
from kombu.exceptions import OperationalError

from app.core.celery_app import celery_app
from app.services import drive_index_store
from app.services.drive_index_store import MAX_ATTEMPTS, RunKey
from app.services.drive_service import download_drive_file
from app.services.event_face_store import event_face_store
from app.services.event_recognition import encode_event_photo

logger = logging.getLogger(__name__)
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}


@celery_app.task(name="events.index_drive_file", ignore_result=True)
def discard_legacy_drive_task(**_kwargs):
    logger.info("Discarded a legacy Drive indexing task")


@celery_app.task(name="events.reconcile_drive_index", ignore_result=True)
def reconcile_drive_index():
    for key, superseded in drive_index_store.list_work():
        if superseded:
            drive_index_store.discard_superseded(key)
            continue
        for file_id, lease_token in drive_index_store.reserve_files(key):
            try:
                index_event_drive_file.apply_async(
                    args=(*map(str, key.params), file_id, str(lease_token)), retry=False, ignore_result=True
                )
            except OperationalError:
                logger.warning("Could not dispatch Drive run %s; reservations will expire", key.run_id)
                return


@celery_app.task(name="events.index_drive_run_file", ignore_result=True)
def index_event_drive_file(tenant_id: str, event_id: str, run_id: str, file_id: str, lease: str):
    key = RunKey(UUID(tenant_id), UUID(event_id), UUID(run_id))
    lease_token = UUID(lease)
    claim = drive_index_store.claim_file(key, file_id, lease_token)
    if claim is None:
        return
    access_token, attempts = claim
    encodings = ()
    error_code, retry_seconds = None, 0
    try:
        image_content = download_drive_file(file_id, access_token)
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        error_code = {401: "drive_reconnect", 403: "drive_access_denied", 404: "drive_file_missing"}.get(
            status, "drive_download_failed"
        )
        if status in RETRYABLE_STATUS_CODES:
            retry_seconds = (15 if status == 429 else 1) * 2 ** (attempts - 1)
    except (httpx.TransportError, SoftTimeLimitExceeded):
        error_code, retry_seconds = "drive_download_failed", 2 ** (attempts - 1)
    except Exception:
        error_code = "drive_download_failed"
    else:
        try:
            encodings = encode_event_photo(image_content)
        except SoftTimeLimitExceeded:
            error_code, retry_seconds = "processing_timeout", 2 ** (attempts - 1)
        except Exception:
            error_code = "face_processing_failed"

    if error_code:
        logger.info("Drive file %s in run %s attempt %d ended with %s", file_id, run_id, attempts, error_code)
    retry_delay = timedelta(seconds=retry_seconds) if retry_seconds and attempts < MAX_ATTEMPTS else None
    drive_index_store.complete_file(
        key, file_id, lease_token, encodings=encodings, error_code=error_code, retry_delay=retry_delay
    )


@celery_app.task(name="events.purge_expired_events", ignore_result=True)
def purge_expired_events():
    for tid, event_id in event_face_store.list_expired_events():
        removed = event_face_store.purge_expired_event(tid, event_id)
        logger.info("Purged %d expired face vector(s) for event %s", removed, event_id)
