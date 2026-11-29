import logging
from typing import Optional
from uuid import UUID

import httpx
import redis
from celery import Task
from celery.exceptions import Retry

from app.core.celery_app import celery_app
from app.core.config import settings
from app.services.ai_service import get_face_encodings
from app.services.drive_service import download_drive_file
from app.services.event_face_store import event_face_store
from app.services.image_cache_service import image_cache_service

logger = logging.getLogger(__name__)
RETRYABLE_STATUS_CODES = {429, 500, 502, 503, 504}
EVENT_INDEX_TTL = 86400
redis_event_client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)


def _finalize_event_file(tenant_id: UUID, event_id: UUID, file_id: str) -> None:
    event_key = str(event_id)
    processed_key = f"event_processed:{event_key}"
    counter_key = f"event_remaining:{event_key}"
    added = redis_event_client.sadd(processed_key, file_id)
    redis_event_client.expire(processed_key, EVENT_INDEX_TTL)
    if added == 1:
        remaining = redis_event_client.decr(counter_key)
        if remaining <= 0:
            event_face_store.update_event_index_status(tenant_id, event_id, "ready")
            logger.info("Event Drive indexing complete for event %s", event_key)


@celery_app.task(bind=True, name="events.index_drive_file", max_retries=3)
def index_event_drive_file(
    self: Task,
    tenant_id: str,
    event_id: str,
    file_id: str,
    file_name: str,
    access_token: Optional[str] = None,
    download_url: Optional[str] = None,
    thumbnail_url: Optional[str] = None,
):
    tid = UUID(tenant_id)
    eid = UUID(event_id)
    try:
        image_content = download_drive_file(file_id, access_token)
        image_cache_service.cache_thumbnail_from_bytes(file_id, image_content, variant="thumb")
        encodings = get_face_encodings(image_content)
        event_face_store.save_event_face_encodings(
            tenant_id=tid,
            event_id=eid,
            file_id=file_id,
            file_name=file_name,
            encodings=encodings,
            download_url=download_url,
            thumbnail_url=thumbnail_url,
        )
        _finalize_event_file(tid, eid, file_id)
    except httpx.HTTPStatusError as exc:
        status_code = exc.response.status_code
        if status_code in RETRYABLE_STATUS_CODES and self.request.retries < self.max_retries:
            countdown = 15 * (2**self.request.retries) if status_code == 429 else 2**self.request.retries
            raise self.retry(exc=exc, countdown=countdown)
        logger.error("HTTP %s indexing file %s in event %s: %s", status_code, file_id, event_id, exc)
        _finalize_event_file(tid, eid, file_id)
    except httpx.TransportError as exc:
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc, countdown=2**self.request.retries)
        logger.error("Transport error indexing file %s in event %s: %s", file_id, event_id, exc)
        _finalize_event_file(tid, eid, file_id)
    except Retry:
        raise
    except Exception as exc:
        logger.error("Error indexing file %s in event %s: %s", file_id, event_id, exc)
        _finalize_event_file(tid, eid, file_id)
