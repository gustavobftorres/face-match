import re

from fastapi import APIRouter, Depends, HTTPException, Request

from app.core.config import settings
from app.db.pool import pooled_connection
from app.db.session import tenant_session
from app.services.branding import logo_token

router = APIRouter()
_LABEL = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")
_RESERVED = frozenset({"admin", "api", "auth", "www"})


def extract_host_and_port(request: Request) -> tuple[str, str]:
    hosts = request.headers.getlist("host")
    if len(hosts) != 1:
        raise HTTPException(404, "Tenant not found")
    raw = hosts[0]
    if raw.count(":") > 1:
        raise HTTPException(404, "Tenant not found")
    hostname, separator, port = raw.partition(":")
    if separator and (not port.isascii() or not port.isdigit() or len(port) > 5 or not 1 <= int(port) <= 65535):
        raise HTTPException(404, "Tenant not found")
    return hostname.lower(), (f":{port}" if separator else "")


def canonical_host(request: Request) -> str:
    host, _ = extract_host_and_port(request)
    labels = host.split(".")
    if (
        not host.isascii()
        or len(host) > 253
        or len(labels) < 2
        or any(not _LABEL.fullmatch(label) for label in labels)
        or labels[0] in _RESERVED
    ):
        raise HTTPException(404, "Tenant not found")
    return host


def build_hub_url(request: Request) -> str:
    host, port_part = extract_host_and_port(request)
    scheme = request.url.scheme or ("https" if settings.SESSION_COOKIE_SECURE else "http")
    labels = host.split(".")
    if len(labels) >= 2 and labels[-1] == "localhost":
        return f"{scheme}://localhost{port_part}"
    if len(labels) >= 3:
        return f"{scheme}://{'.'.join(labels[1:])}{port_part}"
    base = settings.APP_BASE_DOMAIN or "localhost"
    return f"{scheme}://{base}{port_part}"


def tenant_id_for_host(host: str = Depends(canonical_host)):
    with pooled_connection(settings.DATABASE_URL) as connection:
        row = connection.execute("SELECT public.lookup_tenant_hostname(%s)", (host,)).fetchone()
    tenant_id = row[0] if row else None
    if tenant_id is None:
        raise HTTPException(404, "Tenant not found")
    return tenant_id


def get_tenant_context(request: Request, tenant_id=Depends(tenant_id_for_host)):
    with tenant_session(settings.DATABASE_URL, tenant_id) as connection:
        row = connection.execute(
            """SELECT t.name, t.slug,
                      b.logo_png IS NOT NULL, b.logo_url,
                      b.colors, b.theme_version, b.palette,
                      b.theme_key, b.tagline, b.instagram_url,
                      b.category, b.listed_on_hub
               FROM tenants t LEFT JOIN tenant_branding b ON b.tenant_id = t.id
               WHERE t.id = %s AND t.status = 'active'""",
            (tenant_id,),
        ).fetchone()
    if row is None:
        raise HTTPException(404, "Tenant not found")
    (
        name,
        slug,
        has_logo,
        legacy_logo_url,
        colors,
        theme_version,
        palette,
        theme_key,
        tagline,
        instagram_url,
        category,
        listed_on_hub,
    ) = row
    logo_url = f"/api/v1/tenant/logo/{logo_token(tenant_id, theme_version)}.png" if has_logo else legacy_logo_url
    return {
        "name": name,
        "slug": slug,
        "theme_key": theme_key or "custom",
        "category": category or "comunidades",
        "listed_on_hub": True if listed_on_hub is None else bool(listed_on_hub),
        "tagline": tagline,
        "instagram_url": instagram_url,
        "hub_url": build_hub_url(request),
        "branding": {
            "logo_url": logo_url,
            "colors": colors or {},
            "theme_version": theme_version or 1,
            "palette": palette,
        },
    }


@router.get("/tenant/context")
def tenant_context(context: dict = Depends(get_tenant_context)):
    return context
