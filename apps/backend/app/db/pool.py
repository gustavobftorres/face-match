import os
import threading
from contextlib import contextmanager

from psycopg.conninfo import conninfo_to_dict
from psycopg_pool import ConnectionPool

from app.core.config import settings
from app.db.runtime_role import CONNECT_TIMEOUT_SECONDS

_lock = threading.Lock()
_pools: dict[str, ConnectionPool] = {}
_owner_pid = os.getpid()
_inherited: list[ConnectionPool] = []


def _forget_inherited_pools() -> None:
    global _lock, _owner_pid
    _inherited.extend(_pools.values())
    _pools.clear()
    _lock = threading.Lock()
    _owner_pid = os.getpid()


os.register_at_fork(after_in_child=_forget_inherited_pools)


def _connection_kwargs(database_url: str) -> dict:
    kwargs = {"autocommit": True}
    if "connect_timeout" not in conninfo_to_dict(database_url):
        kwargs["connect_timeout"] = CONNECT_TIMEOUT_SECONDS
    return kwargs


def _new_pool(database_url: str) -> ConnectionPool:
    return ConnectionPool(
        database_url,
        min_size=settings.DB_POOL_MIN_SIZE,
        max_size=settings.DB_POOL_MAX_SIZE,
        timeout=settings.DB_POOL_TIMEOUT,
        max_idle=settings.DB_POOL_MAX_IDLE,
        max_lifetime=settings.DB_POOL_MAX_LIFETIME,
        kwargs=_connection_kwargs(database_url),
        check=ConnectionPool.check_connection,
        open=True,
        name="app-runtime",
    )


def get_pool(database_url: str) -> ConnectionPool:
    if not database_url:
        raise RuntimeError("DATABASE_URL is not configured")
    if os.getpid() != _owner_pid:
        _forget_inherited_pools()
    pool = _pools.get(database_url)
    if pool is not None:
        return pool
    with _lock:
        pool = _pools.get(database_url)
        if pool is None:
            pool = _new_pool(database_url)
            _pools[database_url] = pool
        return pool


def open_pool(database_url: str) -> ConnectionPool:
    pool = get_pool(database_url)
    pool.wait(timeout=settings.DB_POOL_TIMEOUT)
    return pool


@contextmanager
def pooled_connection(database_url: str):
    with get_pool(database_url).connection() as connection:
        yield connection


def close_pools() -> None:
    with _lock:
        pools = list(_pools.values())
        _pools.clear()
    for pool in pools:
        pool.close()
