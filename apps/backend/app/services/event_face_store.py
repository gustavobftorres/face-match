import hashlib
from collections.abc import Sequence
from typing import Any
from uuid import UUID

import numpy as np
from psycopg import errors

from app.core.config import settings
from app.db.pool import pooled_connection
from app.db.session import tenant_session
from app.services.storage_service import storage_service


def vector_to_pg_literal(encoding: np.ndarray) -> str:
    arr = np.asarray(encoding, dtype=np.float64).ravel()
    return "[" + ",".join(repr(float(v)) for v in arr) + "]"


def compute_confidence(distance: float, tolerance: float) -> float:
    if tolerance <= 0:
        return 1.0 if distance <= 0 else 0.0
    return max(0.0, round(float(1.0 - (distance / tolerance) * 0.45), 3))


def hash_grant_token(token: str) -> bytes:
    return hashlib.sha256(token.encode("utf-8")).digest()


def record_event_counters(conn, statement: str, params: tuple[Any, ...]) -> None:
    try:
        with conn.transaction():
            conn.execute(
                "SELECT set_config('lock_timeout', %s, true)", (f"{settings.EVENT_COUNTER_LOCK_TIMEOUT_MS}ms",)
            )
            conn.execute(statement, params)
    except errors.LockNotAvailable:
        return


class EventFaceStore:
    def is_published_event(self, tenant_id: UUID, event_id: UUID) -> bool:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            return (
                conn.execute(
                    "SELECT 1 FROM events WHERE id = %s AND status = 'published'",
                    (event_id,),
                ).fetchone()
                is not None
            )

    def search_event_faces(
        self,
        tenant_id: UUID,
        event_id: UUID,
        target_encoding: np.ndarray | Sequence[np.ndarray],
        tolerance: float = 0.6,
    ) -> tuple[int, str | None, list[dict[str, Any]]] | None:
        effective_tolerance = min(tolerance, settings.PUBLIC_SEARCH_MAX_DISTANCE)
        if isinstance(target_encoding, np.ndarray) and target_encoding.ndim == 1:
            query_literals = [vector_to_pg_literal(target_encoding)]
        else:
            query_literals = [vector_to_pg_literal(enc) for enc in target_encoding]
        if not query_literals:
            return None

        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            rows = conn.execute(
                """WITH queries(vec) AS (
                       SELECT unnest(%s::vector[])
                   )
                   SELECT e.photo_count, e.drive_access_token, match.*
                   FROM events e
                   LEFT JOIN LATERAL (
                       SELECT DISTINCT ON (f.file_id)
                              f.file_id, f.file_name, f.download_url, f.thumbnail_url,
                              (f.encoding <-> q.vec) AS distance
                       FROM event_faces f
                       CROSS JOIN queries q
                       WHERE f.tenant_id = e.tenant_id AND f.event_id = e.id
                         AND (f.encoding <-> q.vec) <= %s
                       ORDER BY f.file_id, distance
                   ) match ON true
                   WHERE e.id = %s AND e.status = 'published'
                   ORDER BY match.distance, match.file_id""",
                (query_literals, effective_tolerance, event_id),
            ).fetchall()
            if not rows:
                return None
            total_photos, access_token = rows[0][:2]
            results = [
                {
                    "file_id": file_id,
                    "file_name": file_name,
                    "download_url": download_url,
                    "thumbnail_url": thumbnail_url,
                    "confidence": compute_confidence(distance, tolerance),
                    "needs_review": distance >= settings.PUBLIC_SEARCH_PRIMARY_DISTANCE,
                }
                for _, _, file_id, file_name, download_url, thumbnail_url, distance in rows
                if file_id is not None
            ]
            zero_inc = 1 if not results else 0
            record_event_counters(
                conn,
                """UPDATE events
                   SET search_count = search_count + 1,
                       zero_result_count = zero_result_count + %s
                   WHERE id = %s AND status = 'published'""",
                (zero_inc, event_id),
            )
        return total_photos, access_token, results

    def record_event_download(self, tenant_id: UUID, event_id: UUID) -> None:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            record_event_counters(
                conn,
                "UPDATE events SET download_count = download_count + 1 WHERE id = %s AND status = 'published'",
                (event_id,),
            )

    def get_event_file_meta(
        self,
        tenant_id: UUID,
        event_id: UUID,
        file_id: str,
    ) -> dict[str, Any] | None:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            row = conn.execute(
                """SELECT COALESCE(p.file_name, f.file_name) AS file_name,
                          e.drive_access_token,
                          e.delivery_mode,
                          e.watermark_enabled,
                          e.price_per_photo_cents,
                          t.name,
                          p.storage_key_original,
                          p.storage_key_thumb,
                          p.storage_key_preview,
                          p.storage_key_watermarked_thumb,
                          p.storage_key_watermarked_preview
                   FROM events e
                   JOIN tenants t ON t.id = e.tenant_id
                   LEFT JOIN event_photos p
                     ON p.tenant_id = e.tenant_id AND p.event_id = e.id AND p.file_id = %s
                   LEFT JOIN event_faces f
                     ON f.tenant_id = e.tenant_id AND f.event_id = e.id AND f.file_id = %s
                   WHERE e.id = %s AND e.status = 'published'
                     AND (p.file_id IS NOT NULL OR f.file_id IS NOT NULL)
                   LIMIT 1""",
                (file_id, file_id, event_id),
            ).fetchone()
        if not row:
            return None
        return {
            "file_name": row[0],
            "access_token": row[1],
            "delivery_mode": row[2],
            "watermark_enabled": bool(row[3]),
            "price_per_photo_cents": int(row[4] or 0),
            "tenant_name": row[5],
            "storage_key_original": row[6],
            "storage_key_thumb": row[7],
            "storage_key_preview": row[8],
            "storage_key_watermarked_thumb": row[9],
            "storage_key_watermarked_preview": row[10],
        }

    def has_valid_download_grant(
        self,
        tenant_id: UUID,
        event_id: UUID,
        file_id: str,
        grant_token: str | None,
    ) -> bool:
        if not grant_token:
            return False
        token_hash = hash_grant_token(grant_token)
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            row = conn.execute(
                """SELECT 1
                   FROM download_grants g
                   JOIN orders o ON o.tenant_id = g.tenant_id AND o.id = g.order_id
                   JOIN order_items i ON i.tenant_id = o.tenant_id AND i.order_id = o.id
                   WHERE g.token_hash = %s
                     AND g.event_id = %s
                     AND g.expires_at > now()
                     AND o.status = 'paid'
                     AND i.file_id = %s
                   LIMIT 1""",
                (token_hash, event_id, file_id),
            ).fetchone()
        return row is not None

    def delete_event_photo(self, conn, tenant_id: UUID, event_id: UUID, file_id: str) -> bool:
        photo = conn.execute(
            """DELETE FROM event_photos
               WHERE tenant_id = %s AND event_id = %s AND file_id = %s
               RETURNING storage_key_original, storage_key_thumb, storage_key_preview,
                         storage_key_watermarked_thumb, storage_key_watermarked_preview""",
            (tenant_id, event_id, file_id),
        ).fetchone()
        removed_faces = conn.execute(
            "DELETE FROM event_faces WHERE tenant_id = %s AND event_id = %s AND file_id = %s",
            (tenant_id, event_id, file_id),
        ).rowcount
        if photo is None and removed_faces == 0:
            return False
        if photo is not None:
            for key in photo:
                if key:
                    storage_service.delete(key)
        conn.execute(
            """UPDATE photo_removal_requests
               SET status = 'resolved', resolved_at = now()
               WHERE tenant_id = %s AND event_id = %s AND file_id = %s AND status = 'pending'""",
            (tenant_id, event_id, file_id),
        )
        conn.execute(
            """UPDATE events
               SET photo_count = GREATEST(
                       (SELECT count(DISTINCT file_id) FROM event_photos WHERE tenant_id = %s AND event_id = %s),
                       (SELECT count(DISTINCT file_id) FROM event_faces WHERE tenant_id = %s AND event_id = %s)
                   ),
                   faces_count = (SELECT count(*) FROM event_faces WHERE tenant_id = %s AND event_id = %s),
                   updated_at = now()
               WHERE tenant_id = %s AND id = %s""",
            (tenant_id, event_id, tenant_id, event_id, tenant_id, event_id, tenant_id, event_id),
        )
        return True

    def list_expired_events(self) -> list[tuple[UUID, UUID]]:
        with pooled_connection(settings.DATABASE_URL) as conn:
            rows = conn.execute("SELECT tenant_id, event_id FROM public.list_expired_events()").fetchall()
        return [(row[0], row[1]) for row in rows]

    def purge_expired_event(self, tenant_id: UUID, event_id: UUID) -> int:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            deleted = conn.execute(
                "DELETE FROM event_faces WHERE tenant_id = %s AND event_id = %s",
                (tenant_id, event_id),
            ).rowcount
            conn.execute(
                """UPDATE events
                   SET status = 'closed',
                       faces_count = 0,
                       updated_at = now()
                   WHERE tenant_id = %s AND id = %s AND expires_at IS NOT NULL AND expires_at <= now()""",
                (tenant_id, event_id),
            )
        return deleted


event_face_store = EventFaceStore()
