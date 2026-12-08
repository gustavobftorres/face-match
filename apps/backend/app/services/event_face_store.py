from typing import Any
from uuid import UUID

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
    def is_published_event(self, tenant_id: UUID, event_id: UUID) -> bool:
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            return (
                conn.execute("SELECT 1 FROM events WHERE id = %s AND status = 'published'", (event_id,)).fetchone()
                is not None
            )

    def search_event_faces(
        self,
        tenant_id: UUID,
        event_id: UUID,
        target_encoding: np.ndarray,
        tolerance: float = 0.6,
    ) -> tuple[int, str | None, list[dict[str, Any]]] | None:
        target_literal = vector_to_pg_literal(target_encoding)
        with tenant_session(settings.DATABASE_URL, tenant_id) as conn:
            rows = conn.execute(
                """SELECT e.photo_count, e.drive_access_token, match.*
                   FROM events e
                   LEFT JOIN LATERAL (
                       SELECT f.file_id, f.file_name, f.download_url, f.thumbnail_url,
                              (f.encoding <-> %s::vector) AS distance
                       FROM event_faces f
                       WHERE f.tenant_id = e.tenant_id AND f.event_id = e.id
                         AND (f.encoding <-> %s::vector) <= %s
                   ) match ON true
                   WHERE e.id = %s AND e.status = 'published'
                   ORDER BY match.distance""",
                (target_literal, target_literal, float(tolerance), event_id),
            ).fetchall()
        if not rows:
            return None
        total_photos, access_token = rows[0][:2]
        best_by_file: dict[str, dict[str, Any]] = {}
        for _, _, file_id, file_name, download_url, thumbnail_url, distance in rows:
            if file_id is None:
                continue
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
        return total_photos, access_token, results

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
