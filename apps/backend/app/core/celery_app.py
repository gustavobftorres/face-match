import logging
import os

from celery import Celery
from celery.signals import worker_init, worker_process_shutdown

from app.core.config import settings
from app.db.pool import close_pools
from app.db.runtime_role import assert_safe_runtime_role

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)


def ensure_ssl_cert_reqs(url: str) -> str:
    if not url:
        return url
    url = url.strip().strip("'").strip('"')
    if url.startswith("rediss://") and "ssl_cert_reqs" not in url:
        separator = "&" if "?" in url else "?"
        url += f"{separator}ssl_cert_reqs=CERT_NONE"
    return url


redis_url = ensure_ssl_cert_reqs(settings.REDIS_URL)

if "CELERY_BROKER_URL" in os.environ:
    os.environ["CELERY_BROKER_URL"] = ensure_ssl_cert_reqs(os.environ["CELERY_BROKER_URL"])
if "CELERY_RESULT_BACKEND" in os.environ:
    os.environ["CELERY_RESULT_BACKEND"] = ensure_ssl_cert_reqs(os.environ["CELERY_RESULT_BACKEND"])
if "REDIS_URL" in os.environ:
    os.environ["REDIS_URL"] = ensure_ssl_cert_reqs(os.environ["REDIS_URL"])

celery_app = Celery(
    "worker",
    broker=redis_url,
    backend=redis_url,
    broker_use_ssl={"ssl_cert_reqs": "CERT_NONE"} if redis_url.startswith("rediss://") else None,
    redis_backend_use_ssl={"ssl_cert_reqs": "CERT_NONE"} if redis_url.startswith("rediss://") else None,
    include=["app.workers.event_drive_tasks"],
)
celery_app.conf.update(
    beat_schedule={
        "reconcile-event-drive-indexes": {
            "task": "events.reconcile_drive_index",
            "schedule": 5.0,
            "options": {"expires": 30},
        },
        "purge-expired-event-vectors": {
            "task": "events.purge_expired_events",
            "schedule": 3600.0,
            "options": {"expires": 600},
        },
    },
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    worker_prefetch_multiplier=1,
    worker_max_tasks_per_child=50,
    task_acks_late=True,
    task_reject_on_worker_lost=True,
    task_soft_time_limit=360,
    task_time_limit=420,
)


@worker_init.connect
def refuse_unsafe_runtime_role(**_kwargs) -> None:
    try:
        assert_safe_runtime_role(settings.DATABASE_URL)
    except Exception as error:
        logging.getLogger(__name__).critical("%s", error)
        raise SystemExit(1) from error


@worker_process_shutdown.connect
def close_database_pools(**_kwargs) -> None:
    close_pools()
