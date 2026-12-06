from typing import Any
from uuid import UUID, uuid4

import numpy as np

from app.core.config import settings
from app.db.session import tenant_session


def vector_to_pg_literal(encoding: np.ndarray) -> str:
    arr = np.asarray(encoding, dtype=np.float64).ravel()
    return "[" + ",".join(repr(float(v)) for v in arr) + "]"


def compute_confidence(distance: float, tolerance: float) -> float:
    if tolerance <= 0:
        return 1.0 if distance <= 0 else 0.0
    return max(0.0, round(float(1.0 - (distance / tolerance) * 0.45), 3))


class EventFaceStore:
    def reset_event_faces(self, tenant_id: UUID, event_id: UUID) -> None:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            conn.execute(
                "DELETE FROM event_faces WHERE tenant_id = %s AND event_id = %s",
                (tenant_id, event_id),
            )
            conn.execute(
                "UPDATE events SET faces_count = 0, updated_at = now() WHERE id = %s",
                (event_id,),
            )

    def save_event_face_encodings(
        self,
        tenant_id: UUID,
        event_id: UUID,
        file_id: str,
        file_name: str,
        encodings: list[np.ndarray],
        download_url: str | None = None,
        thumbnail_url: str | None = None,
    ) -> int:
        rows = [
            (
                uuid4(),
                tenant_id,
                event_id,
                file_id,
                file_name,
                download_url,
                thumbnail_url,
                vector_to_pg_literal(encoding),
            )
            for encoding in encodings
        ]
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            conn.execute(
                "DELETE FROM event_faces WHERE tenant_id = %s AND event_id = %s AND file_id = %s",
                (tenant_id, event_id, file_id),
            )
            if rows:
                with conn.cursor() as cur:
                    cur.executemany(
                        """INSERT INTO event_faces
                           (id, tenant_id, event_id, file_id, file_name, download_url, thumbnail_url, encoding)
                           VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector)""",
                        rows,
                    )
            conn.execute(
                """UPDATE events
                   SET faces_count = (SELECT count(*) FROM event_faces WHERE tenant_id = %s AND event_id = %s),
                       updated_at = now()
                   WHERE id = %s""",
                (tenant_id, event_id, event_id),
            )
        return len(encodings)

    def update_event_index_status(
        self,
        tenant_id: UUID,
        event_id: UUID,
        status: str,
        photo_count: int | None = None,
    ) -> None:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            if photo_count is not None:
                conn.execute(
                    """UPDATE events
                       SET index_status = %s,
                           photo_count = %s,
                           indexed_at = CASE WHEN %s = 'ready' THEN now() ELSE indexed_at END,
                           updated_at = now()
                       WHERE id = %s""",
                    (status, photo_count, status, event_id),
                )
            else:
                conn.execute(
                    """UPDATE events
                       SET index_status = %s,
                           indexed_at = CASE WHEN %s = 'ready' THEN now() ELSE indexed_at END,
                           updated_at = now()
                       WHERE id = %s""",
                    (status, status, event_id),
                )

    def get_published_event_search_info(self, tenant_id: UUID, event_id: UUID) -> tuple[int, str | None] | None:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            return conn.execute(
                "SELECT photo_count, drive_access_token FROM events WHERE id = %s AND status = 'published'",
                (event_id,),
            ).fetchone()

    def search_event_faces(
        self,
        tenant_id: UUID,
        event_id: UUID,
        target_encoding: np.ndarray,
        tolerance: float = 0.6,
    ) -> list[dict[str, Any]]:
        if tolerance < 0:
            return []
        target_literal = vector_to_pg_literal(target_encoding)
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            rows = conn.execute(
                """SELECT f.file_id, f.file_name, f.download_url, f.thumbnail_url, (f.encoding <-> %s::vector) AS distance
                   FROM event_faces f
                   JOIN events e ON e.tenant_id = f.tenant_id AND e.id = f.event_id
                   WHERE f.event_id = %s
                     AND e.status = 'published'
                     AND (f.encoding <-> %s::vector) <= %s
                   ORDER BY distance ASC""",
                (target_literal, event_id, target_literal, float(tolerance)),
            ).fetchall()
        best_by_file: dict[str, dict[str, Any]] = {}
        for file_id, file_name, download_url, thumbnail_url, distance in rows:
            confidence = compute_confidence(float(distance), float(tolerance))
            if file_id not in best_by_file or confidence > best_by_file[file_id]["confidence"]:
                best_by_file[file_id] = {
                    "file_id": file_id,
                    "file_name": file_name,
                    "download_url": download_url,
                    "thumbnail_url": thumbnail_url,
                    "confidence": confidence,
                }
        results = list(best_by_file.values())
        results.sort(key=lambda item: item["confidence"], reverse=True)
        return results

    def get_event_file_meta(
        self,
        tenant_id: UUID,
        event_id: UUID,
        file_id: str,
    ) -> dict[str, str | None] | None:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            row = conn.execute(
                """SELECT f.file_name, e.drive_access_token
                   FROM event_faces f
                   JOIN events e ON e.tenant_id = f.tenant_id AND e.id = f.event_id
                   WHERE f.event_id = %s AND f.file_id = %s AND e.status = 'published'
                   LIMIT 1""",
                (event_id, file_id),
            ).fetchone()
        if not row:
            return None
        return {"file_name": row[0], "access_token": row[1]}


event_face_store = EventFaceStore()
