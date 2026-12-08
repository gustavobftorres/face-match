from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID, uuid4

from psycopg import sql

from app.core.config import settings
from app.db.pool import pooled_connection
from app.db.session import tenant_session
from app.services.event_face_store import vector_to_pg_literal

MAX_ATTEMPTS = 4
QUEUED_LEASE = timedelta(minutes=2)
RUNNING_LEASE = timedelta(seconds=450)
FILES_PER_RUN = 8

RUN_SUMMARY = """
    (SELECT jsonb_build_object(
        'id', r.id, 'folder_id', r.folder_id, 'state', r.state,
        'listed', count(f.file_id),
        'with_face', count(*) FILTER (WHERE f.state = 'with_face'),
        'no_face', count(*) FILTER (WHERE f.state = 'no_face'),
        'failed', count(*) FILTER (WHERE f.state = 'failed'),
        'remaining', count(*) FILTER (WHERE f.state IN ('pending', 'queued', 'running'))
    )
    FROM drive_index_runs r
    JOIN drive_index_files f ON (f.tenant_id, f.event_id, f.run_id) = (r.tenant_id, r.event_id, r.id)
    WHERE (r.tenant_id, r.event_id) = (events.tenant_id, events.id) AND r.state <> 'superseded'
    GROUP BY r.tenant_id, r.event_id, r.id)
"""


@dataclass(frozen=True)
class RunKey:
    tenant_id: UUID
    event_id: UUID
    run_id: UUID

    @property
    def params(self):
        return self.tenant_id, self.event_id, self.run_id


def lock_event(conn, tenant_id: UUID, event_id: UUID, *, shared: bool = False) -> bool:
    mode = sql.SQL("KEY SHARE") if shared else sql.SQL("UPDATE")
    return (
        conn.execute(
            sql.SQL("SELECT id FROM events WHERE tenant_id = %s AND id = %s FOR {}").format(mode),
            (tenant_id, event_id),
        ).fetchone()
        is not None
    )


def start_run(conn, tenant_id: UUID, event_id: UUID, folder_id: str, access_token: str | None, files: list[dict]):
    key = RunKey(tenant_id, event_id, uuid4())
    conn.execute(
        """UPDATE drive_index_runs SET state = 'superseded', access_token = NULL
           WHERE tenant_id = %s AND event_id = %s AND state <> 'superseded'""",
        (tenant_id, event_id),
    )
    conn.execute(
        "INSERT INTO drive_index_runs (tenant_id, event_id, id, folder_id, access_token) VALUES (%s, %s, %s, %s, %s)",
        (*key.params, folder_id, access_token),
    )
    conn.execute(
        """INSERT INTO drive_index_files (tenant_id, event_id, run_id, file_id, file_name, download_url, thumbnail_url)
           SELECT %s, %s, %s, f.file_id, f.file_name, f.download_url, f.thumbnail_url
           FROM unnest(%s::text[], %s::text[], %s::text[], %s::text[])
                AS f(file_id, file_name, download_url, thumbnail_url)""",
        (
            *key.params,
            [file["id"] for file in files],
            [file.get("name", "") for file in files],
            [file.get("webContentLink") for file in files],
            [file.get("thumbnailLink") for file in files],
        ),
    )


def failed_files(conn, key: RunKey):
    rows = conn.execute(
        """SELECT f.file_id, f.file_name, f.error_code
           FROM drive_index_runs r LEFT JOIN drive_index_files f
             ON (f.tenant_id, f.event_id, f.run_id) = (r.tenant_id, r.event_id, r.id) AND f.state = 'failed'
           WHERE r.tenant_id = %s AND r.event_id = %s AND r.id = %s AND r.state <> 'superseded'
           ORDER BY f.file_name, f.file_id""",
        key.params,
    ).fetchall()
    if not rows:
        return None
    return [
        {"file_id": file_id, "file_name": name, "error_code": error}
        for file_id, name, error in rows
        if file_id is not None
    ]


def retry_run(conn, key: RunKey, access_token: str | None) -> bool:
    updated = conn.execute(
        """UPDATE drive_index_runs
           SET state = 'indexing', access_token = coalesce(%s, access_token), dispatched_at = NULL
           WHERE tenant_id = %s AND event_id = %s AND id = %s AND state = 'failed'""",
        (access_token, *key.params),
    )
    if not updated.rowcount:
        return False
    conn.execute(
        """UPDATE drive_index_files SET state = 'pending', attempts = 0, available_at = now(), error_code = NULL
           WHERE tenant_id = %s AND event_id = %s AND run_id = %s AND state = 'failed'""",
        key.params,
    )
    return True


def list_work():
    with pooled_connection(settings.DATABASE_URL) as conn:
        rows = conn.execute(
            "SELECT tenant_id, event_id, run_id, superseded FROM public.list_drive_index_work()"
        ).fetchall()
    return [(RunKey(tenant_id, event_id, run_id), superseded) for tenant_id, event_id, run_id, superseded in rows]


def discard_superseded(key: RunKey):
    with tenant_session(settings.DATABASE_URL, key.tenant_id) as conn:
        conn.execute(
            "DELETE FROM drive_index_runs WHERE tenant_id = %s AND event_id = %s AND id = %s AND state = 'superseded'",
            key.params,
        )


def lock_indexing_run(conn, key: RunKey):
    if not lock_event(conn, key.tenant_id, key.event_id):
        return None
    return conn.execute(
        """SELECT folder_id, access_token FROM drive_index_runs
           WHERE tenant_id = %s AND event_id = %s AND id = %s AND state = 'indexing'""",
        key.params,
    ).fetchone()


def reserve_files(key: RunKey) -> list[tuple[str, UUID]]:
    with tenant_session(settings.DATABASE_URL, key.tenant_id) as conn:
        run = lock_indexing_run(conn, key)
        if run is None:
            return []
        exhausted = conn.execute(
            """UPDATE drive_index_files SET state = 'failed', lease_token = NULL, error_code = 'worker_lost'
               WHERE tenant_id = %s AND event_id = %s AND run_id = %s AND state = 'running'
                 AND available_at <= clock_timestamp() AND attempts >= %s""",
            (*key.params, MAX_ATTEMPTS),
        )
        if (
            exhausted.rowcount
            and not conn.execute(
                """SELECT 1 FROM drive_index_files
               WHERE tenant_id = %s AND event_id = %s AND run_id = %s
                 AND state IN ('pending', 'queued', 'running') LIMIT 1""",
                key.params,
            ).fetchone()
        ):
            finalize_run(conn, key, run)
            return []
        active = conn.execute(
            """SELECT count(*) FROM drive_index_files WHERE tenant_id = %s AND event_id = %s AND run_id = %s
                 AND state IN ('queued', 'running') AND available_at > clock_timestamp()""",
            key.params,
        ).fetchone()[0]
        token = uuid4()
        rows = conn.execute(
            """WITH due AS (
                   SELECT file_id FROM drive_index_files
                   WHERE tenant_id = %s AND event_id = %s AND run_id = %s
                     AND state IN ('pending', 'queued', 'running') AND available_at <= clock_timestamp()
                     AND attempts < %s
                   ORDER BY available_at, file_id LIMIT %s
               )
               UPDATE drive_index_files f SET state = 'queued', lease_token = %s, available_at = clock_timestamp() + %s
               FROM due WHERE f.tenant_id = %s AND f.event_id = %s AND f.run_id = %s AND f.file_id = due.file_id
               RETURNING f.file_id""",
            (*key.params, MAX_ATTEMPTS, max(0, FILES_PER_RUN - active), token, QUEUED_LEASE, *key.params),
        ).fetchall()
        if rows:
            conn.execute(
                "UPDATE drive_index_runs SET dispatched_at = now() WHERE tenant_id = %s AND event_id = %s AND id = %s",
                key.params,
            )
        return [(file_id, token) for (file_id,) in rows]


def claim_file(key: RunKey, file_id: str, lease_token: UUID) -> tuple[str | None, int] | None:
    with tenant_session(settings.DATABASE_URL, key.tenant_id) as conn:
        if not lock_event(conn, key.tenant_id, key.event_id, shared=True):
            return None
        return conn.execute(
            """UPDATE drive_index_files f
               SET state = 'running', attempts = f.attempts + 1, available_at = clock_timestamp() + %s
               FROM drive_index_runs r
               WHERE (r.tenant_id, r.event_id, r.id) = (f.tenant_id, f.event_id, f.run_id)
                 AND r.state = 'indexing'
                 AND f.tenant_id = %s AND f.event_id = %s AND f.run_id = %s AND f.file_id = %s
                 AND f.lease_token = %s AND f.state = 'queued' AND f.available_at > clock_timestamp()
               RETURNING r.access_token, f.attempts""",
            (RUNNING_LEASE, *key.params, file_id, lease_token),
        ).fetchone()


def complete_file(
    key: RunKey,
    file_id: str,
    lease_token: UUID,
    *,
    encodings=(),
    error_code: str | None = None,
    retry_delay: timedelta | None = None,
) -> None:
    if retry_delay is not None:
        state, error_code = "pending", None
    elif error_code is not None:
        state = "failed"
    else:
        state = "with_face" if len(encodings) else "no_face"
    vectors = [vector_to_pg_literal(encoding) for encoding in encodings] if state == "with_face" else []
    with tenant_session(settings.DATABASE_URL, key.tenant_id) as conn:
        if not lock_event(conn, key.tenant_id, key.event_id):
            return
        run = conn.execute(
            """WITH completed AS (
                   UPDATE drive_index_files f
                   SET state = %s, error_code = %s, available_at = clock_timestamp() + %s, lease_token = NULL
                   FROM drive_index_runs r
                   WHERE (r.tenant_id, r.event_id, r.id) = (f.tenant_id, f.event_id, f.run_id)
                     AND r.state = 'indexing'
                     AND f.tenant_id = %s AND f.event_id = %s AND f.run_id = %s AND f.file_id = %s
                     AND f.lease_token = %s AND f.state = 'running' AND f.available_at > clock_timestamp()
                   RETURNING f.tenant_id, f.event_id, f.run_id, f.file_id, f.state, r.folder_id, r.access_token
               ), staged AS (
                   INSERT INTO drive_index_faces (tenant_id, event_id, run_id, file_id, id, encoding)
                   SELECT c.tenant_id, c.event_id, c.run_id, c.file_id, pg_catalog.gen_random_uuid(), v.encoding::vector
                   FROM completed c CROSS JOIN unnest(%s::text[]) v(encoding)
               )
               SELECT c.folder_id, c.access_token FROM completed c
               WHERE c.state <> 'pending' AND NOT EXISTS (
                   SELECT 1 FROM drive_index_files other
                   WHERE (other.tenant_id, other.event_id, other.run_id) = (c.tenant_id, c.event_id, c.run_id)
                     AND other.file_id <> c.file_id AND other.state IN ('pending', 'queued', 'running')
               )""",
            (state, error_code, retry_delay or timedelta(0), *key.params, file_id, lease_token, vectors),
        ).fetchone()
        if run is not None:
            finalize_run(conn, key, run)


def finalize_run(conn, key: RunKey, run: tuple[str, str | None]) -> None:
    listed, failed = conn.execute(
        """SELECT count(*), count(*) FILTER (WHERE state = 'failed') FROM drive_index_files
           WHERE tenant_id = %s AND event_id = %s AND run_id = %s""",
        key.params,
    ).fetchone()
    if failed:
        conn.execute(
            "UPDATE drive_index_runs SET state = 'failed' WHERE tenant_id = %s AND event_id = %s AND id = %s",
            key.params,
        )
        return
    conn.execute("DELETE FROM event_faces WHERE tenant_id = %s AND event_id = %s", key.params[:2])
    faces = conn.execute(
        """INSERT INTO event_faces (id, tenant_id, event_id, file_id, file_name, download_url, thumbnail_url, encoding)
           SELECT v.id, v.tenant_id, v.event_id, v.file_id, f.file_name, f.download_url, f.thumbnail_url, v.encoding
           FROM drive_index_faces v JOIN drive_index_files f USING (tenant_id, event_id, run_id, file_id)
           WHERE v.tenant_id = %s AND v.event_id = %s AND v.run_id = %s""",
        key.params,
    ).rowcount
    conn.execute(
        """UPDATE events SET drive_folder_id = %s, drive_access_token = %s, photo_count = %s, faces_count = %s,
                             index_status = 'ready', indexed_at = now(), updated_at = now()
           WHERE tenant_id = %s AND id = %s""",
        (*run, listed, faces, *key.params[:2]),
    )
    conn.execute(
        "UPDATE drive_index_runs SET state = 'ready', access_token = NULL WHERE tenant_id = %s AND event_id = %s AND id = %s",
        key.params,
    )
    conn.execute("DELETE FROM drive_index_faces WHERE tenant_id = %s AND event_id = %s AND run_id = %s", key.params)
