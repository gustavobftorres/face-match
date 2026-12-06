from contextlib import contextmanager
from uuid import UUID

from app.db.pool import pooled_connection


@contextmanager
def tenant_session(database_url: str, tenant_id: UUID):
    tenant_id = UUID(str(tenant_id))
    with pooled_connection(database_url) as connection:
        with connection.transaction():
            connection.execute("SELECT set_config('app.tenant_id', %s, true)", (str(tenant_id),))
            yield connection
