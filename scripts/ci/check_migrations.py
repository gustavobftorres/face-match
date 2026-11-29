import os
import sys
from pathlib import Path

import psycopg

BACKEND_ROOT = Path(__file__).resolve().parents[2] / "apps" / "backend"
sys.path.insert(0, str(BACKEND_ROOT))

PRIVILEGES = ("SELECT", "INSERT", "UPDATE", "DELETE", "TRUNCATE", "REFERENCES", "TRIGGER")


def fail(message: str) -> None:
    print(f"::error::{message}")
    sys.exit(1)


def check_applied(conn) -> None:
    files = sorted(path.name for path in (BACKEND_ROOT / "app" / "db" / "migrations").glob("*.sql"))
    applied = sorted(row[0] for row in conn.execute("SELECT name FROM schema_migrations"))
    if applied != files:
        fail(f"applied migrations {applied} differ from migration files {files}")
    print(f"ok: {len(files)} migrations applied")


def check_runtime_role(conn, role: str) -> None:
    flags = conn.execute("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = %s", (role,)).fetchone()
    if flags is None:
        fail(f"runtime role {role} does not exist")
    if any(flags):
        fail(f"runtime role {role} must not be SUPERUSER or BYPASSRLS")
    print(f"ok: runtime role {role} is non-privileged")


def check_tenant_tables(conn, role: str) -> None:
    rows = conn.execute(
        """SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r'
             AND (c.relname = 'tenants' OR EXISTS (
                 SELECT 1 FROM information_schema.columns k
                 WHERE k.table_schema = 'public' AND k.table_name = c.relname AND k.column_name = 'tenant_id'))
           ORDER BY c.relname"""
    ).fetchall()
    unprotected = []
    for table, enabled, forced in rows:
        if enabled and forced:
            continue
        reachable = [
            privilege
            for privilege in PRIVILEGES
            if conn.execute("SELECT has_table_privilege(%s, %s, %s)", (role, f"public.{table}", privilege)).fetchone()[
                0
            ]
        ]
        if reachable:
            unprotected.append(f"{table} ({', '.join(reachable)})")
    if unprotected:
        fail(f"tenant tables reachable by {role} without FORCE ROW LEVEL SECURITY: {'; '.join(unprotected)}")
    print(f"ok: {len(rows)} tenant tables are FORCE RLS or unreachable by {role}")


def main() -> None:
    from app.db.migrate import migrate
    from app.db.provision_context import provision

    database_url = os.environ["MIGRATION_DATABASE_URL"]
    role = os.environ.get("RUNTIME_ROLE", "app_runtime")
    for _ in range(2):
        migrate(database_url)
        provision(database_url, role)
    print("ok: migrate + provision_context ran twice from an empty database")
    with psycopg.connect(database_url) as conn:
        check_applied(conn)
        check_runtime_role(conn, role)
        check_tenant_tables(conn, role)


if __name__ == "__main__":
    main()
