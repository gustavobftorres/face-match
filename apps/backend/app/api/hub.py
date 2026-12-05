from fastapi import APIRouter, HTTPException, Request

from app.api.tenant_context import extract_host_and_port
from app.core.config import settings
from app.db.pool import pooled_connection
from app.services.branding import logo_token

router = APIRouter()


def fetch_hub_client_rows():
    with pooled_connection(settings.DATABASE_URL) as conn:
        return conn.execute("SELECT * FROM public.list_public_hub_clients()").fetchall()


def build_client_origin(request: Request, slug: str, primary_hostname: str | None) -> tuple[str, str]:
    incoming_host, port_part = extract_host_and_port(request)
    scheme = request.url.scheme or ("https" if settings.SESSION_COOKIE_SECURE else "http")
    if incoming_host in {"localhost", "127.0.0.1"}:
        target_host = f"{slug}.localhost"
        return target_host, f"{scheme}://{target_host}{port_part}"
    if primary_hostname and not primary_hostname.endswith(".localhost"):
        return primary_hostname, f"{scheme}://{primary_hostname}{port_part}"
    base = incoming_host[4:] if incoming_host.startswith("www.") else incoming_host
    target_host = f"{slug}.{base}"
    return target_host, f"{scheme}://{target_host}{port_part}"


@router.get("/hub/clients")
def list_hub_clients(request: Request):
    hostname, _ = extract_host_and_port(request)
    if not settings.is_hub_host(hostname):
        raise HTTPException(404, "Not found")
    rows = fetch_hub_client_rows()
    clients = []
    for row in rows:
        (
            tid,
            name,
            slug,
            primary_hostname,
            theme_key,
            tagline,
            instagram_url,
            palette,
            colors,
            theme_version,
            has_logo,
            published_event_count,
            recent_events,
        ) = row
        target_host, client_url = build_client_origin(request, slug, primary_hostname)
        logo_url = f"{client_url}/api/v1/tenant/logo/{logo_token(tid, theme_version or 1)}.png" if has_logo else None
        formatted_events = [
            {
                "id": item["id"],
                "name": item["name"],
                "slug": item["slug"],
                "description": item.get("description"),
                "photo_count": item.get("photo_count", 0),
                "faces_count": item.get("faces_count", 0),
                "index_status": item.get("index_status", "idle"),
                "indexed_at": item.get("indexed_at"),
                "url": f"{client_url}/eventos/{item['slug']}",
            }
            for item in (recent_events or [])
        ]
        clients.append(
            {
                "id": str(tid),
                "name": name,
                "slug": slug,
                "hostname": target_host,
                "url": client_url,
                "theme_key": theme_key or "custom",
                "tagline": tagline,
                "instagram_url": instagram_url,
                "branding": {
                    "logo_url": logo_url,
                    "palette": palette,
                    "colors": colors or {},
                    "theme_version": theme_version or 1,
                },
                "published_event_count": int(published_event_count or 0),
                "recent_events": formatted_events,
            }
        )
    return {"clients": clients}
