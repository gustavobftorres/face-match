import psycopg
from psycopg.conninfo import conninfo_to_dict

CONNECT_TIMEOUT_SECONDS = 10

RUNBOOK_HINT = (
    "Connect DATABASE_URL as a dedicated runtime login role (NOSUPERUSER NOBYPASSRLS NOCREATEROLE, not the owner of "
    "the database, schema public or its tables, not a member of any privileged role) provisioned with "
    "`DATABASE_URL=<owner-url> python -m app.db.provision_context app_runtime`; see AGENTS.md section 3 and ADR-002."
)

ROLE_ATTRIBUTES_QUERY = (
    "SELECT current_user, rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = current_user"
)

PREDEFINED_DATA_ROLES = (
    "pg_read_all_data",
    "pg_write_all_data",
    "pg_execute_server_program",
    "pg_write_server_files",
    "pg_read_server_files",
)

PREDEFINED_MEMBERSHIPS_QUERY = """
SELECT r.rolname
FROM pg_roles r
WHERE r.rolname = ANY(%s)
  AND pg_has_role(current_user, r.oid, 'MEMBER')
ORDER BY r.rolname
"""

DATABASE_OWNER_QUERY = """
SELECT current_database(), pg_get_userbyid(d.datdba)
FROM pg_database d
WHERE d.datname = current_database()
  AND pg_has_role(current_user, d.datdba, 'MEMBER')
"""

SCHEMA_OWNER_QUERY = """
SELECT pg_get_userbyid(n.nspowner)
FROM pg_namespace n
WHERE n.nspname = 'public'
  AND pg_has_role(current_user, n.nspowner, 'MEMBER')
"""

PRIVILEGED_MEMBERSHIPS_QUERY = """
SELECT r.rolname
FROM pg_roles r
WHERE (r.rolsuper OR r.rolbypassrls)
  AND r.rolname <> current_user
  AND pg_has_role(current_user, r.oid, 'MEMBER')
ORDER BY r.rolname
"""

OWNED_TABLES_QUERY = """
SELECT c.relname, pg_get_userbyid(c.relowner)
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND pg_has_role(current_user, c.relowner, 'MEMBER')
ORDER BY c.relname
"""


class UnsafeRuntimeRoleError(RuntimeError):
    pass


def find_runtime_role_violations(connection: psycopg.Connection) -> list[str]:
    role, is_superuser, bypasses_rls, creates_roles = connection.execute(ROLE_ATTRIBUTES_QUERY).fetchone()
    violations = []
    if is_superuser:
        violations.append(f"role {role!r} is SUPERUSER")
    if bypasses_rls:
        violations.append(f"role {role!r} has BYPASSRLS")
    if creates_roles:
        violations.append(f"role {role!r} has CREATEROLE")
    privileged = [row[0] for row in connection.execute(PRIVILEGED_MEMBERSHIPS_QUERY).fetchall()]
    if privileged:
        violations.append(
            f"role {role!r} is a direct or inherited member of SUPERUSER/BYPASSRLS role(s): {', '.join(privileged)}"
        )
    predefined = [
        row[0] for row in connection.execute(PREDEFINED_MEMBERSHIPS_QUERY, (list(PREDEFINED_DATA_ROLES),)).fetchall()
    ]
    if predefined:
        violations.append(f"role {role!r} is a member of predefined data role(s): {', '.join(predefined)}")
    database_owner = connection.execute(DATABASE_OWNER_QUERY).fetchone()
    if database_owner:
        violations.append(
            f"role {role!r} owns or is a member of the owner ({database_owner[1]}) of database {database_owner[0]!r}"
        )
    schema_owner = connection.execute(SCHEMA_OWNER_QUERY).fetchone()
    if schema_owner:
        violations.append(f"role {role!r} owns or is a member of the owner ({schema_owner[0]}) of schema public")
    owned = connection.execute(OWNED_TABLES_QUERY).fetchall()
    if owned:
        owners = sorted({owner for _, owner in owned})
        tables = ", ".join(table for table, _ in owned)
        violations.append(
            f"role {role!r} owns or is a member of the owner ({', '.join(owners)}) of public tables: {tables}"
        )
    return violations


def assert_safe_runtime_role(database_url: str) -> None:
    if not database_url or not database_url.strip():
        raise UnsafeRuntimeRoleError(f"DATABASE_URL is empty. {RUNBOOK_HINT}")
    timeout = (
        {} if "connect_timeout" in conninfo_to_dict(database_url) else {"connect_timeout": CONNECT_TIMEOUT_SECONDS}
    )
    with psycopg.connect(database_url, **timeout) as connection:
        connection.read_only = True
        violations = find_runtime_role_violations(connection)
        connection.rollback()
    if violations:
        raise UnsafeRuntimeRoleError(
            "Refusing to start: DATABASE_URL uses an unsafe database role because "
            + "; ".join(violations)
            + f". {RUNBOOK_HINT}"
        )
