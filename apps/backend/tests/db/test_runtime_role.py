import os
from contextlib import contextmanager
from uuid import uuid4

import psycopg
import pytest
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import make_conninfo

from app.core.celery_app import refuse_unsafe_runtime_role
from app.core.config import settings
from app.db.migrate import migrate
from app.db.provision_context import provision
from app.db.runtime_role import UnsafeRuntimeRoleError, assert_safe_runtime_role

ADMIN = os.getenv("TEST_DATABASE_ADMIN_URL")
RUNTIME = os.getenv("TEST_DATABASE_RUNTIME_URL")
needs_db = pytest.mark.skipif(not ADMIN or not RUNTIME, reason="disposable PostgreSQL URLs not configured")
PASSWORD = "throwaway-" + uuid4().hex


def test_empty_database_url_is_refused_with_runbook_hint():
    for url in ("", "   "):
        with pytest.raises(UnsafeRuntimeRoleError) as error:
            assert_safe_runtime_role(url)
        assert "DATABASE_URL is empty" in str(error.value)
        assert "provision_context app_runtime" in str(error.value)
        assert "AGENTS.md section 3" in str(error.value)


def test_worker_init_hook_exits_when_database_url_is_unsafe(monkeypatch):
    monkeypatch.setattr(settings, "DATABASE_URL", "")
    with pytest.raises(SystemExit) as error:
        refuse_unsafe_runtime_role()
    assert error.value.code == 1


def admin_execute(statement, *identifiers, dbname=None):
    url = make_conninfo(ADMIN, dbname=dbname) if dbname else ADMIN
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(sql.SQL(statement).format(*[sql.Identifier(name) for name in identifiers]))


def url_for(role, dbname=None):
    extra = {"dbname": dbname} if dbname else {}
    return make_conninfo(ADMIN, user=role, password=PASSWORD, **extra)


def refusal_for(url):
    with pytest.raises(UnsafeRuntimeRoleError) as error:
        assert_safe_runtime_role(url)
    message = str(error.value)
    assert "provision_context app_runtime" in message
    return message


@contextmanager
def throwaway_roles():
    suffix = uuid4().hex[:12]
    created = []
    databases = []

    def create(prefix, options=""):
        name = f"fm_{prefix}_{suffix}"
        admin_execute("CREATE ROLE {} " + options, name)
        created.append(name)
        return name

    def create_database(owner):
        name = f"fm_db_{suffix}_{len(databases)}"
        databases.append(name)
        admin_execute("CREATE DATABASE {} OWNER {}", name, owner)
        return name

    try:
        yield create, suffix, create_database
    finally:
        for name in databases:
            admin_execute("DROP DATABASE IF EXISTS {} WITH (FORCE)", name)
        for name in reversed(created):
            admin_execute("DROP OWNED BY {} CASCADE", name)
            admin_execute("DROP ROLE IF EXISTS {}", name)


@pytest.fixture(scope="module")
def provisioned_runtime():
    migrate(ADMIN)
    with psycopg.connect(RUNTIME) as conn:
        role = conn.execute("SELECT current_user").fetchone()[0]
    provision(ADMIN, role)
    return role


@needs_db
def test_provisioned_runtime_role_passes(provisioned_runtime):
    assert_safe_runtime_role(RUNTIME)


@needs_db
def test_owner_superuser_url_is_refused(provisioned_runtime):
    message = refusal_for(ADMIN)
    assert "is SUPERUSER" in message
    assert "public tables" in message


@needs_db
def test_bypassrls_role_is_refused(provisioned_runtime):
    with throwaway_roles() as (create, _, _db):
        role = create("bypass", f"LOGIN PASSWORD '{PASSWORD}' NOSUPERUSER BYPASSRLS")
        message = refusal_for(url_for(role))
        assert "has BYPASSRLS" in message
        assert "SUPERUSER/BYPASSRLS role" not in message


@needs_db
def test_member_of_bypassrls_role_is_refused(provisioned_runtime):
    with throwaway_roles() as (create, _, _db):
        privileged = create("privileged", "NOLOGIN NOSUPERUSER BYPASSRLS")
        intermediate = create("intermediate", "NOLOGIN NOSUPERUSER NOBYPASSRLS")
        admin_execute("GRANT {} TO {}", privileged, intermediate)
        role = create("member", f"LOGIN PASSWORD '{PASSWORD}' NOSUPERUSER NOBYPASSRLS")
        admin_execute("GRANT {} TO {}", intermediate, role)
        message = refusal_for(url_for(role))
        assert "member of SUPERUSER/BYPASSRLS role(s)" in message
        assert privileged in message
        assert "has BYPASSRLS" not in message


@needs_db
def test_table_owner_and_owner_members_are_refused(provisioned_runtime):
    with throwaway_roles() as (create, suffix, _db):
        owner = create("owner", f"LOGIN PASSWORD '{PASSWORD}' NOSUPERUSER NOBYPASSRLS")
        table = f"fm_owned_{suffix}"
        admin_execute("CREATE TABLE public.{} (id int)", table)
        admin_execute("ALTER TABLE public.{} OWNER TO {}", table, owner)
        for role in (owner, create("owner_member", f"LOGIN PASSWORD '{PASSWORD}' NOSUPERUSER NOBYPASSRLS NOINHERIT")):
            if role != owner:
                admin_execute("GRANT {} TO {}", owner, role)
            message = refusal_for(url_for(role))
            assert "owns or is a member of the owner" in message
            assert table in message
            assert "SUPERUSER" not in message.split(". Connect")[0]


def admin_role():
    with psycopg.connect(ADMIN) as conn:
        return conn.execute("SELECT current_user").fetchone()[0]


def login_options(extra=""):
    return f"LOGIN PASSWORD '{PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE {extra}"


def violations_of(message):
    return message.split(". Connect")[0]


@needs_db
def test_createrole_role_is_refused(provisioned_runtime):
    with throwaway_roles() as (create, _, _db):
        role = create("creator", f"LOGIN PASSWORD '{PASSWORD}' NOSUPERUSER NOBYPASSRLS CREATEROLE")
        assert violations_of(refusal_for(url_for(role))).endswith(f"role '{role}' has CREATEROLE")


@needs_db
def test_member_of_predefined_data_roles_is_refused(provisioned_runtime):
    with psycopg.connect(ADMIN) as conn:
        present = [
            row[0]
            for row in conn.execute(
                "SELECT rolname FROM pg_roles WHERE rolname IN ('pg_read_all_data', 'pg_write_all_data', 'pg_read_server_files')"
            ).fetchall()
        ]
    assert present
    with throwaway_roles() as (create, _, _db):
        for index, predefined in enumerate(present):
            role = create(f"data{index}", login_options())
            admin_execute("GRANT {} TO {}", predefined, role)
            message = violations_of(refusal_for(url_for(role)))
            assert f"member of predefined data role(s): {predefined}" in message
            assert "SUPERUSER" not in message and "owner" not in message


@needs_db
def test_database_owner_is_refused(provisioned_runtime):
    with throwaway_roles() as (create, _, create_database):
        role = create("dbowner", login_options())
        database = create_database(role)
        admin_execute("ALTER SCHEMA public OWNER TO {}", admin_role(), dbname=database)
        message = violations_of(refusal_for(url_for(role, database)))
        assert f"owner ({role}) of database '{database}'" in message
        assert "schema public" not in message
        assert "SUPERUSER" not in message


@needs_db
def test_schema_public_owner_member_is_refused(provisioned_runtime):
    with throwaway_roles() as (create, _, create_database):
        schema_owner = create("schemaowner", "NOLOGIN NOSUPERUSER NOBYPASSRLS")
        role = create("schemamember", login_options("NOINHERIT"))
        admin_execute("GRANT {} TO {}", schema_owner, role)
        database = create_database(admin_role())
        admin_execute("ALTER SCHEMA public OWNER TO {}", schema_owner, dbname=database)
        admin_execute("GRANT CONNECT ON DATABASE {} TO {}", database, role)
        message = violations_of(refusal_for(url_for(role, database)))
        assert f"owner ({schema_owner}) of schema public" in message
        assert "of database" not in message
        assert "SUPERUSER" not in message


@needs_db
def test_default_schema_owner_makes_database_owner_unsafe(provisioned_runtime):
    with throwaway_roles() as (create, _, create_database):
        role = create("defaultowner", login_options())
        database = create_database(role)
        message = violations_of(refusal_for(url_for(role, database)))
        assert "of database" in message
        assert "of schema public" in message


def test_connect_timeout_is_applied_unless_url_sets_one(monkeypatch):
    seen = []

    def fake_connect(url, **kwargs):
        seen.append(kwargs)
        raise psycopg.OperationalError("unreachable")

    monkeypatch.setattr(psycopg, "connect", fake_connect)
    for url in ("postgresql://u:p@db.invalid/fm", "postgresql://u:p@db.invalid/fm?connect_timeout=3"):
        with pytest.raises(psycopg.OperationalError):
            assert_safe_runtime_role(url)
    assert seen == [{"connect_timeout": 10}, {}]


@needs_db
def test_api_lifespan_refuses_owner_and_accepts_runtime(provisioned_runtime, monkeypatch):
    from app.main import app

    monkeypatch.setattr(settings, "DATABASE_URL", ADMIN)
    with pytest.raises(UnsafeRuntimeRoleError):
        with TestClient(app):
            pass
    monkeypatch.setattr(settings, "DATABASE_URL", RUNTIME)
    with TestClient(app) as client:
        assert client.get("/api/v1/openapi.json").status_code == 200
