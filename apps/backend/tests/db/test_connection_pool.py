import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from uuid import uuid4

import numpy as np
import psycopg
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
from psycopg.pq import TransactionStatus
from psycopg_pool import PoolTimeout

from app.api import public_events
from app.api.public_events import router as public_events_router
from app.core.config import settings
from app.db.migrate import migrate
from app.db.pool import close_pools, get_pool, pooled_connection
from app.db.provision_context import provision as provision_runtime
from app.db.provision_tenant import provision as provision_tenant
from app.db.session import tenant_session
from app.main import database_pool_exhausted
from app.services.event_face_store import vector_to_pg_literal
from app.services.image_cache_service import ImageCacheService

ADMIN, RUNTIME = os.getenv("TEST_DATABASE_ADMIN_URL"), os.getenv("TEST_DATABASE_RUNTIME_URL")
pytestmark = pytest.mark.skipif(not ADMIN or not RUNTIME, reason="disposable PostgreSQL URLs not configured")
V1 = "/api/v1"
ENCODING = np.full(128, 0.01)


def jpeg():
    out = BytesIO()
    Image.new("RGB", (32, 24), (10, 120, 200)).save(out, format="JPEG")
    return out.getvalue()


def context_of(conn):
    return conn.execute("SELECT current_setting('app.tenant_id', true)").fetchone()[0]


@pytest.fixture
def world(monkeypatch, tmp_path):
    migrate(ADMIN)
    with psycopg.connect(RUNTIME) as conn:
        role = conn.execute("SELECT current_user").fetchone()[0]
    provision_runtime(ADMIN, role)
    close_pools()
    monkeypatch.setattr(settings, "DATABASE_URL", RUNTIME)
    monkeypatch.setattr(settings, "DB_POOL_MIN_SIZE", 1)
    monkeypatch.setattr(settings, "DB_POOL_MAX_SIZE", 1)
    monkeypatch.setattr(settings, "DB_POOL_TIMEOUT", 5.0)
    suffix = uuid4().hex[:10]
    tenants = {}
    for key in ("a", "b"):
        info = provision_tenant(
            ADMIN, f"Pool {key}", f"pool{key}-{suffix}", f"pool{key}-{suffix}.example.test", f"{key}@example.test"
        )
        published, closed = uuid4(), uuid4()
        with psycopg.connect(ADMIN) as conn:
            conn.execute(
                "INSERT INTO events (id, tenant_id, name, slug, status) VALUES (%s, %s, 'P', %s, 'published'), (%s, %s, 'C', %s, 'closed')",
                (published, info["tenant_id"], f"p-{suffix}", closed, info["tenant_id"], f"c-{suffix}"),
            )
            for event_id, file_id in ((published, f"{key}pub{suffix}"), (closed, f"{key}closed{suffix}")):
                conn.execute(
                    "INSERT INTO event_faces (id, tenant_id, event_id, file_id, file_name, encoding) VALUES (%s, %s, %s, %s, 'x.jpg', %s::vector)",
                    (uuid4(), info["tenant_id"], event_id, file_id, vector_to_pg_literal(ENCODING)),
                )
        tenants[key] = {
            "id": info["tenant_id"],
            "host": info["hostname"],
            "published": published,
            "closed": closed,
            "pub_file": f"{key}pub{suffix}",
            "closed_file": f"{key}closed{suffix}",
        }
    cache = ImageCacheService(cache_dir=str(tmp_path / "cache"))
    for tenant in tenants.values():
        for file_id in (tenant["pub_file"], tenant["closed_file"]):
            cache.save_variant_bytes(file_id, "thumb", jpeg())
    monkeypatch.setattr(public_events, "image_cache_service", cache)
    monkeypatch.setattr(public_events, "encode_selfie", lambda _data: ENCODING)
    monkeypatch.setattr(settings, "PREWARM_THUMBNAILS_ON_SEARCH", False)
    app = FastAPI()
    app.add_exception_handler(PoolTimeout, database_pool_exhausted)
    app.include_router(public_events_router, prefix=V1)

    def client(host):
        return TestClient(app, base_url=f"https://{host}")

    yield {"tenants": tenants, "client": client}
    close_pools()


def test_pool_is_capped_and_reuses_one_physical_connection(world):
    a = world["tenants"]["a"]
    pids = set()
    for _ in range(5):
        with pooled_connection(RUNTIME) as conn:
            pids.add(conn.info.backend_pid)
        with tenant_session(RUNTIME, a["id"]) as conn:
            pids.add(conn.info.backend_pid)
    assert len(pids) == 1
    assert get_pool(RUNTIME).get_stats()["pool_max"] == 1


def test_context_is_cleared_after_exception_and_sql_error(world):
    a = world["tenants"]["a"]
    with tenant_session(RUNTIME, a["id"]) as conn:
        pid = conn.info.backend_pid
    with pytest.raises(RuntimeError):
        with tenant_session(RUNTIME, a["id"]) as conn:
            assert conn.execute("SELECT count(*) FROM events").fetchone()[0] == 2
            raise RuntimeError("boom")
    with pytest.raises(psycopg.errors.DivisionByZero):
        with tenant_session(RUNTIME, a["id"]) as conn:
            conn.execute("SELECT 1 / 0")
    with pooled_connection(RUNTIME) as conn:
        pooled_conn = conn
        assert conn.info.backend_pid == pid
        assert conn.info.transaction_status == TransactionStatus.IDLE
        assert context_of(conn) in (None, "")
        assert conn.execute("SELECT count(*) FROM events").fetchone()[0] == 0
        assert conn.execute("SELECT count(*) FROM event_faces").fetchone()[0] == 0
        assert conn.execute("SELECT count(*) FROM tenants").fetchone()[0] == 0
    assert pooled_conn.info.transaction_status == TransactionStatus.IDLE


def test_open_transaction_left_by_caller_is_closed_before_reuse(world):
    a = world["tenants"]["a"]
    with pooled_connection(RUNTIME) as conn:
        pid = conn.info.backend_pid
        conn.execute("BEGIN")
        conn.execute("SELECT set_config('app.tenant_id', %s, true)", (str(a["id"]),))
    with pooled_connection(RUNTIME) as conn:
        assert conn.info.backend_pid == pid
        assert context_of(conn) in (None, "")
        assert conn.execute("SELECT count(*) FROM events").fetchone()[0] == 0


def test_broken_connection_is_discarded_and_replaced_without_context(world):
    a = world["tenants"]["a"]
    with pytest.raises(psycopg.OperationalError):
        with tenant_session(RUNTIME, a["id"]) as conn:
            pid = conn.info.backend_pid
            with psycopg.connect(ADMIN, autocommit=True) as admin:
                admin.execute("SELECT pg_terminate_backend(%s)", (pid,))
            conn.execute("SELECT 1")
    with pooled_connection(RUNTIME) as conn:
        assert conn.info.backend_pid != pid
        assert context_of(conn) in (None, "")
        assert conn.execute("SELECT count(*) FROM events").fetchone()[0] == 0


def test_alternating_tenants_on_one_physical_connection_see_only_their_rows(world):
    tenants = world["tenants"]
    pids = set()
    for key in ("a", "b", "a", "b", "b", "a"):
        tenant = tenants[key]
        with tenant_session(RUNTIME, tenant["id"]) as conn:
            pids.add(conn.info.backend_pid)
            assert context_of(conn) == str(tenant["id"])
            assert {row[0] for row in conn.execute("SELECT id FROM events").fetchall()} == {
                tenant["published"],
                tenant["closed"],
            }
            assert {str(row[0]) for row in conn.execute("SELECT DISTINCT tenant_id FROM event_faces").fetchall()} == {
                str(tenant["id"])
            }
            assert [str(row[0]) for row in conn.execute("SELECT id FROM tenants").fetchall()] == [str(tenant["id"])]
    assert len(pids) == 1


def test_warm_cache_never_serves_closed_or_foreign_files(world):
    a, b = world["tenants"]["a"], world["tenants"]["b"]
    host_a, host_b = world["client"](a["host"]), world["client"](b["host"])

    def image(client, event_id, file_id):
        return client.get(f"{V1}/public/events/{event_id}/images/{file_id}?size=thumb").status_code

    for _ in range(2):
        assert image(host_a, a["published"], a["pub_file"]) == 200
        assert image(host_a, a["closed"], a["closed_file"]) == 404
        assert image(host_a, a["published"], a["closed_file"]) == 404
        assert image(host_a, a["published"], b["pub_file"]) == 404
        assert image(host_a, b["published"], b["pub_file"]) == 404
        assert image(host_b, a["published"], a["pub_file"]) == 404
        assert image(host_b, b["published"], b["pub_file"]) == 200
        assert image(host_b, b["closed"], b["closed_file"]) == 404

    search = {"target_face": "eA==", "tolerance": 0.6}
    found = host_a.post(f"{V1}/public/events/{a['published']}/search", json=search)
    assert found.status_code == 200
    assert [m["file_id"] for m in found.json()["matches"]] == [a["pub_file"]]
    assert host_a.post(f"{V1}/public/events/{a['closed']}/search", json=search).status_code == 404
    assert host_a.post(f"{V1}/public/events/{b['published']}/search", json=search).status_code == 404

    with psycopg.connect(ADMIN) as conn:
        conn.execute("UPDATE events SET status = 'closed' WHERE id = %s", (a["published"],))
    assert image(host_a, a["published"], a["pub_file"]) == 404
    assert host_a.post(f"{V1}/public/events/{a['published']}/search", json=search).status_code == 404
    assert image(host_b, b["published"], b["pub_file"]) == 200


def runtime_backends(admin, role):
    return admin.execute(
        "SELECT count(*) FROM pg_stat_activity WHERE usename = %s AND datname = current_database()", (role,)
    ).fetchone()[0]


def test_exhausted_pool_answers_503_then_recovers(world, monkeypatch):
    close_pools()
    monkeypatch.setattr(settings, "DB_POOL_TIMEOUT", 0.3)
    client = world["client"](world["tenants"]["a"]["host"])
    assert client.get(f"{V1}/public/events").status_code == 200
    with pooled_connection(RUNTIME):
        started = time.monotonic()
        response = client.get(f"{V1}/public/events")
        assert time.monotonic() - started < 3
    assert response.status_code == 503
    assert response.headers["retry-after"] == "1"
    assert client.get(f"{V1}/public/events").status_code == 200


def test_concurrent_requests_stay_within_the_pool_cap(world, monkeypatch):
    close_pools()
    monkeypatch.setattr(settings, "DB_POOL_MAX_SIZE", 2)
    with psycopg.connect(RUNTIME) as conn:
        role = conn.execute("SELECT current_user").fetchone()[0]
    a, b = world["tenants"]["a"], world["tenants"]["b"]
    with psycopg.connect(ADMIN, autocommit=True) as admin:
        deadline = time.monotonic() + 5
        while runtime_backends(admin, role) and time.monotonic() < deadline:
            time.sleep(0.05)
        assert runtime_backends(admin, role) == 0
        peak, done = [0], threading.Event()

        def sample():
            with psycopg.connect(ADMIN, autocommit=True) as monitor:
                while not done.is_set():
                    peak[0] = max(peak[0], runtime_backends(monitor, role))
                    time.sleep(0.002)

        def request(index):
            tenant = a if index % 2 else b
            client = world["client"](tenant["host"])
            path = f"{V1}/public/events/{tenant['published']}/images/{tenant['pub_file']}?size=thumb"
            return [client.get(path).status_code for _ in range(5)]

        sampler = threading.Thread(target=sample)
        sampler.start()
        try:
            with ThreadPoolExecutor(max_workers=16) as executor:
                statuses = [code for codes in executor.map(request, range(16)) for code in codes]
        finally:
            done.set()
            sampler.join()
    assert statuses == [200] * 80
    assert 1 <= peak[0] <= 2


def test_search_ranks_best_face_per_file_and_keeps_uncertain_candidates(world, monkeypatch):
    tenant = world["tenants"]["a"]
    event_id = tenant["published"]
    with psycopg.connect(ADMIN) as conn:
        for file_id, distance in (
            ("group", 0.59),
            ("possible", 0.58),
            ("group", 0.54995),
            ("outside", 0.61),
            ("first", 0.5499),
        ):
            vector = ENCODING.copy()
            vector[0] += distance
            conn.execute(
                "INSERT INTO event_faces (id, tenant_id, event_id, file_id, file_name, encoding) VALUES (%s, %s, %s, %s, 'x.jpg', %s::vector)",
                (uuid4(), tenant["id"], event_id, file_id, vector_to_pg_literal(vector)),
            )
    client = world["client"](tenant["host"])
    path = f"{V1}/public/events/{event_id}/search"
    body = {"target_face": "eA=="}
    matches = client.post(path, json=body).json()["matches"]
    assert [(match["file_id"], match["needs_review"]) for match in matches] == [
        (tenant["pub_file"], False),
        ("first", False),
        ("group", False),
        ("possible", True),
    ]
    assert matches[1]["confidence"] == matches[2]["confidence"]
    assert len(client.post(path, json={**body, "tolerance": 0.5}).json()["matches"]) == 1
    assert client.post(path, json={**body, "tolerance": 0.61}).status_code == 422
    monkeypatch.setattr(settings, "PUBLIC_SEARCH_MAX_DISTANCE", 0.55)
    monkeypatch.setattr(settings, "PUBLIC_SEARCH_PRIMARY_DISTANCE", 0.50)
    strict = client.post(path, json={**body, "tolerance": 0.6}).json()["matches"]
    assert [(match["file_id"], match["needs_review"]) for match in strict] == [
        (tenant["pub_file"], False),
        ("first", True),
        ("group", True),
    ]
    assert len(client.post(path, json={**body, "tolerance": 0.5}).json()["matches"]) == 1
