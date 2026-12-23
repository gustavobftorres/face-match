import re
import threading
import time

import psycopg
from fastapi import APIRouter, HTTPException, Query, Request

from app.api.tenant_context import extract_host_and_port
from app.core.config import settings
from app.db.pool import pooled_connection
from app.db.provision_tenant import RESERVED_SLUGS
from app.schemas.requests import HubSignupRequest
from app.services.branding import logo_token
from app.services.password_service import hash_password

router = APIRouter()
_EMAIL = re.compile(r'^[^@\s,;<>()\[\]\\"]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\.[a-z]{2,}$')
VALID_CATEGORIES = frozenset({"esportes", "festas", "comunidades", "corporativo"})
_HUB_CACHE_TTL_SECONDS = 15.0
_hub_cache_lock = threading.Lock()
_hub_cache_rows: list | None = None
_hub_cache_expires_at = 0.0


def invalidate_hub_cache() -> None:
    global _hub_cache_rows, _hub_cache_expires_at
    with _hub_cache_lock:
        _hub_cache_rows = None
        _hub_cache_expires_at = 0.0


def fetch_hub_client_rows():
    global _hub_cache_rows, _hub_cache_expires_at
    now = time.monotonic()
    with _hub_cache_lock:
        if _hub_cache_rows is not None and now < _hub_cache_expires_at:
            return _hub_cache_rows
    with pooled_connection(settings.DATABASE_URL) as conn:
        rows = conn.execute("SELECT * FROM public.list_public_hub_clients()").fetchall()
    with _hub_cache_lock:
        _hub_cache_rows = rows
        _hub_cache_expires_at = time.monotonic() + _HUB_CACHE_TTL_SECONDS
    return rows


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
def list_hub_clients(request: Request, category: str | None = Query(default=None)):
    hostname, _ = extract_host_and_port(request)
    if not settings.is_hub_host(hostname):
        raise HTTPException(404, "Not found")
    if category is not None and category not in VALID_CATEGORIES:
        raise HTTPException(422, "Invalid category")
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
        ) = row[:13]
        client_category = row[13] if len(row) > 13 and row[13] else "comunidades"
        if category and client_category != category:
            continue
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
                "delivery_mode": item.get("delivery_mode", "free"),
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
                "category": client_category,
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


@router.post("/hub/signup", status_code=201)
def hub_signup(body: HubSignupRequest, request: Request):
    hostname, _ = extract_host_and_port(request)
    if not settings.is_hub_host(hostname):
        raise HTTPException(404, "Not found")
    clean_name = body.name.strip()
    if len(clean_name) < 2:
        raise HTTPException(422, "Nome da marca muito curto.")
    clean_slug = body.slug.strip().lower()
    if clean_slug in RESERVED_SLUGS:
        raise HTTPException(422, "Este endereço é reservado. Escolha outro slug.")
    clean_email = body.owner_email.strip().lower()
    if not _EMAIL.fullmatch(clean_email):
        raise HTTPException(422, "Informe um e-mail válido.")

    target_host, client_url = build_client_origin(request, clean_slug, None)
    password_hash = hash_password(body.password)

    try:
        with pooled_connection(settings.DATABASE_URL) as conn:
            with conn.transaction():
                row = conn.execute(
                    "SELECT public.register_self_service_tenant(%s, %s, %s, %s, %s, %s, %s)",
                    (
                        clean_name,
                        clean_slug,
                        target_host,
                        clean_email,
                        password_hash,
                        body.category,
                        body.listed_on_hub,
                    ),
                ).fetchone()
    except psycopg.errors.UniqueViolation as exc:
        detail = str(exc)
        if "email" in detail:
            raise HTTPException(409, "Este e-mail já está cadastrado.") from None
        raise HTTPException(409, "Este endereço (slug) já está em uso.") from None

    invalidate_hub_cache()
    tenant_id = str(row[0])
    return {
        "tenant_id": tenant_id,
        "name": clean_name,
        "slug": clean_slug,
        "hostname": target_host,
        "category": body.category,
        "listed_on_hub": body.listed_on_hub,
        "url": client_url,
        "panel_url": f"{client_url}/painel",
    }
