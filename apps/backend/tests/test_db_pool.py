import asyncio
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from psycopg_pool import PoolTimeout

from app import main
from app.api import public_events
from app.api.tenant_context import tenant_id_for_host
from app.db import pool as db_pool
from app.main import app


@pytest.fixture
def fake_pools(monkeypatch):
    created = []

    def fake_new_pool(url):
        created.append(url)
        return object()

    monkeypatch.setattr(db_pool, "_new_pool", fake_new_pool)
    monkeypatch.setattr(db_pool, "_pools", {})
    monkeypatch.setattr(db_pool, "_inherited", [])
    monkeypatch.setattr(db_pool, "_owner_pid", db_pool.os.getpid())
    return created


def test_pool_is_shared_per_url_within_a_process(fake_pools):
    first = db_pool.get_pool("postgresql://a/db")
    assert db_pool.get_pool("postgresql://a/db") is first
    assert db_pool.get_pool("postgresql://b/db") is not first
    assert fake_pools == ["postgresql://a/db", "postgresql://b/db"]


def test_pool_is_recreated_after_pid_change_without_closing_the_inherited_one(fake_pools, monkeypatch):
    parent = db_pool.get_pool("postgresql://a/db")
    child_pid = db_pool._owner_pid + 1
    monkeypatch.setattr(db_pool.os, "getpid", lambda: child_pid)
    child = db_pool.get_pool("postgresql://a/db")
    assert child is not parent
    assert db_pool._inherited == [parent]
    assert db_pool.get_pool("postgresql://a/db") is child
    assert len(fake_pools) == 2


def test_fork_hook_forgets_pools(fake_pools):
    parent = db_pool.get_pool("postgresql://a/db")
    db_pool._forget_inherited_pools()
    assert db_pool._inherited == [parent]
    assert db_pool.get_pool("postgresql://a/db") is not parent


def test_empty_database_url_is_refused(fake_pools):
    with pytest.raises(RuntimeError):
        db_pool.get_pool("")
    assert fake_pools == []


def test_pool_settings_come_from_config(monkeypatch):
    captured = {}

    class FakePool:
        check_connection = object()

        def __init__(self, conninfo, **kwargs):
            captured.update(kwargs, conninfo=conninfo)

    monkeypatch.setattr(db_pool, "ConnectionPool", FakePool)
    monkeypatch.setattr(db_pool.settings, "DB_POOL_MIN_SIZE", 2)
    monkeypatch.setattr(db_pool.settings, "DB_POOL_MAX_SIZE", 7)
    monkeypatch.setattr(db_pool.settings, "DB_POOL_TIMEOUT", 3.5)
    db_pool._new_pool("postgresql://a/db")
    assert captured["conninfo"] == "postgresql://a/db"
    assert (captured["min_size"], captured["max_size"], captured["timeout"]) == (2, 7, 3.5)
    assert captured["check"] is FakePool.check_connection
    assert captured["kwargs"] == {"autocommit": True, "connect_timeout": 10}
    db_pool._new_pool("postgresql://a/db?connect_timeout=3")
    assert captured["kwargs"] == {"autocommit": True}


def test_min_size_above_max_size_fails_when_the_pool_is_opened(monkeypatch):
    monkeypatch.setattr(db_pool, "_pools", {})
    monkeypatch.setattr(db_pool.settings, "DB_POOL_MIN_SIZE", 5)
    monkeypatch.setattr(db_pool.settings, "DB_POOL_MAX_SIZE", 2)
    with pytest.raises(ValueError):
        db_pool.open_pool("postgresql://nobody@127.0.0.1:1/none")
    assert db_pool._pools == {}


def test_lifespan_opens_the_pool_and_closes_it_even_if_the_image_cache_fails(monkeypatch):
    events = []

    async def failing_close():
        events.append("cache")
        raise RuntimeError("cache close failed")

    monkeypatch.setattr(main, "assert_safe_runtime_role", lambda url: events.append("role"))
    monkeypatch.setattr(main, "open_pool", lambda url: events.append("open"))
    monkeypatch.setattr(main, "close_pools", lambda: events.append("close"))
    monkeypatch.setattr(main.image_cache_service, "close", failing_close)
    with pytest.raises(RuntimeError):
        with TestClient(app):
            assert events == ["role", "open"]
    assert events == ["role", "open", "cache", "close"]


def test_lifespan_fails_at_startup_when_the_pool_cannot_open(monkeypatch):
    closed = []

    def refuse(url):
        raise PoolTimeout("pool initialization incomplete after 10.0 sec")

    monkeypatch.setattr(main, "assert_safe_runtime_role", lambda url: None)
    monkeypatch.setattr(main, "open_pool", refuse)
    monkeypatch.setattr(main, "close_pools", lambda: closed.append(True))
    with pytest.raises(PoolTimeout):
        with TestClient(app):
            pass
    assert closed == [True]


def test_close_pools_closes_and_forgets(monkeypatch):
    closed = []

    class FakePool:
        def close(self):
            closed.append(self)

    pools = {"a": FakePool(), "b": FakePool()}
    monkeypatch.setattr(db_pool, "_pools", pools)
    db_pool.close_pools()
    assert len(closed) == 2 and pools == {}


def test_pool_exhaustion_returns_503():
    def exhausted():
        raise PoolTimeout("couldn't get a connection after 10.00 sec")

    app.dependency_overrides[tenant_id_for_host] = exhausted
    try:
        response = TestClient(app).get("/api/v1/public/events")
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 503
    assert response.headers["retry-after"] == "1"


def test_search_reads_the_event_off_the_event_loop(monkeypatch):
    calls = []

    def running_loop():
        try:
            asyncio.get_running_loop()
            return True
        except RuntimeError:
            return False

    def fake_event_read(_tid, _eid):
        calls.append(running_loop())
        return None

    monkeypatch.setattr(public_events.event_face_store, "get_published_event_search_info", fake_event_read)
    app.dependency_overrides[tenant_id_for_host] = lambda: uuid4()
    try:
        response = TestClient(app).post(f"/api/v1/public/events/{uuid4()}/search", json={"target_face": "eA=="})
    finally:
        app.dependency_overrides.clear()
    assert response.status_code == 404
    assert calls == [False]
