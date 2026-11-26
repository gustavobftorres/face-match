import argparse
import os
import pathlib
import sys
from uuid import UUID, uuid4

import psycopg

from app.core.config import REPO_ROOT, settings
from app.db.provision_tenant import provision
from app.services.branding import process_logo

INITIAL_CLIENTS = (
    {
        "name": "Siqui",
        "slug": "siqui",
        "theme_key": "siqui",
        "tagline": "Se não for quebrar, fica em casa!",
        "instagram_url": "https://www.instagram.com/_siqui/",
    },
    {
        "name": "AnyClub",
        "slug": "anyclub",
        "theme_key": "anyclub",
        "tagline": "any pace. any sport. any club",
        "instagram_url": "https://www.instagram.com/anyclubfl/",
    },
    {
        "name": "Apogee",
        "slug": "apogee",
        "theme_key": "apogee",
        "tagline": "We are building the future",
        "instagram_url": "https://www.instagram.com/apogeefln/",
    },
)

SIQUI_LEGACY_FOLDER_ID = "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"
SIQUI_EVENT_SLUG = "16-10-2026-siqui"


def _tenant_id_by_slug(database_url: str, slug: str) -> str | None:
    with psycopg.connect(database_url) as conn:
        row = conn.execute("SELECT id FROM tenants WHERE slug = %s", (slug,)).fetchone()
    return str(row[0]) if row else None


def _migrate_siqui_legacy_folder(database_url: str, siqui_tenant_id: str) -> dict:
    with psycopg.connect(database_url) as conn:
        with conn.transaction():
            has_legacy = conn.execute(
                """SELECT 1 FROM information_schema.tables
                   WHERE table_schema = 'public' AND table_name = 'folders'"""
            ).fetchone()
            if not has_legacy:
                return {"migrated": False, "reason": "no_legacy_table"}
            folder = conn.execute(
                """SELECT id, name, drive_folder_id, access_token, photo_count, faces_count, status, indexed_at
                   FROM public.folders WHERE id = %s""",
                (SIQUI_LEGACY_FOLDER_ID,),
            ).fetchone()
            if not folder:
                return {"migrated": False, "reason": "legacy_folder_not_found"}
            folder_id, name, drive_folder_id, access_token, photo_count, faces_count, status, indexed_at = folder
            existing_event = conn.execute(
                "SELECT id FROM public.events WHERE tenant_id = %s AND slug = %s",
                (UUID(siqui_tenant_id), SIQUI_EVENT_SLUG),
            ).fetchone()
            if existing_event:
                event_id = existing_event[0]
            else:
                event_id = uuid4()
                conn.execute(
                    """INSERT INTO public.events
                       (id, tenant_id, name, slug, description, status, drive_folder_id, drive_access_token, photo_count, faces_count, index_status, indexed_at)
                       VALUES (%s, %s, %s, %s, %s, 'published', %s, %s, %s, %s, %s, %s::timestamptz)""",
                    (
                        event_id,
                        UUID(siqui_tenant_id),
                        name,
                        SIQUI_EVENT_SLUG,
                        "Álbum oficial da Siqui em Florianópolis.",
                        drive_folder_id,
                        access_token,
                        photo_count,
                        faces_count,
                        status if status in ("idle", "indexing", "ready", "failed") else "ready",
                        indexed_at,
                    ),
                )
            existing_faces = conn.execute(
                "SELECT count(*) FROM public.event_faces WHERE tenant_id = %s AND event_id = %s",
                (UUID(siqui_tenant_id), event_id),
            ).fetchone()[0]
            copied = 0
            if existing_faces == 0:
                legacy_rows = conn.execute(
                    """SELECT file_id, file_name, download_url, thumbnail_url, encoding::text
                       FROM public.faces WHERE folder_id = %s""",
                    (folder_id,),
                ).fetchall()
                if legacy_rows:
                    with conn.cursor() as cur:
                        cur.executemany(
                            """INSERT INTO public.event_faces
                               (id, tenant_id, event_id, file_id, file_name, download_url, thumbnail_url, encoding)
                               VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector)""",
                            [
                                (
                                    uuid4(),
                                    UUID(siqui_tenant_id),
                                    event_id,
                                    row[0],
                                    row[1],
                                    row[2],
                                    row[3],
                                    row[4],
                                )
                                for row in legacy_rows
                            ],
                        )
                    copied = len(legacy_rows)
                conn.execute(
                    """UPDATE public.events
                       SET photo_count = %s,
                           faces_count = (SELECT count(*) FROM public.event_faces WHERE tenant_id = %s AND event_id = %s),
                           index_status = 'ready',
                           status = 'published',
                           updated_at = now()
                       WHERE id = %s""",
                    (photo_count, UUID(siqui_tenant_id), event_id, event_id),
                )
            return {
                "migrated": True,
                "event_id": str(event_id),
                "existing_faces": existing_faces,
                "copied_faces": copied,
            }


def _seed_client_logo(database_url: str, tenant_id: str, slug: str) -> bool:
    logo_path = REPO_ROOT / "apps" / "frontend" / "public" / "clients" / f"{slug}.png"
    if not logo_path.is_file():
        return False
    clean_png = process_logo(logo_path.read_bytes())
    with psycopg.connect(database_url) as conn:
        with conn.transaction():
            updated = conn.execute(
                """UPDATE public.tenant_branding
                   SET logo_png = %s, theme_version = theme_version + 1
                   WHERE tenant_id = %s AND logo_png IS NULL""",
                (clean_png, UUID(tenant_id)),
            ).rowcount
    return updated > 0


def seed(database_url: str, owner_email: str, owner_password: str | None, base_domain: str) -> dict:
    results = {}
    clean_base = base_domain.strip().lower()
    for client in INITIAL_CLIENTS:
        slug = client["slug"]
        existing_id = _tenant_id_by_slug(database_url, slug)
        hostnames = [f"{slug}.localhost"]
        if clean_base and clean_base != "localhost":
            hostnames.append(f"{slug}.{clean_base}")
        client_res = None
        for host in hostnames:
            client_res = provision(
                database_url=database_url,
                name=client["name"],
                slug=slug,
                hostname=host,
                owner_email=owner_email,
                existing_tenant_id=existing_id,
                theme_key=client["theme_key"],
                tagline=client["tagline"],
                instagram_url=client["instagram_url"],
                owner_password=owner_password,
            )
            existing_id = client_res["tenant_id"]
        _seed_client_logo(database_url, client_res["tenant_id"], slug)
        results[slug] = client_res
    siqui_migration = _migrate_siqui_legacy_folder(database_url, results["siqui"]["tenant_id"])
    return {"clients": results, "siqui_migration": siqui_migration}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Seed initial clients and migrate Siqui legacy Drive album")
    parser.add_argument("--owner-email", default=os.getenv("SEED_OWNER_EMAIL", "admin@facematch.local"))
    parser.add_argument("--owner-password", default=os.getenv("SEED_OWNER_PASSWORD"))
    parser.add_argument("--base-domain", default=os.getenv("APP_BASE_DOMAIN", settings.APP_BASE_DOMAIN))
    args = parser.parse_args(argv)
    database_url = (
        os.getenv("DATABASE_ADMIN_URL")
        or os.getenv("DATABASE_URL_UNPOOLED")
        or os.getenv("DATABASE_URL")
        or settings.DATABASE_ADMIN_URL
        or settings.DATABASE_URL_UNPOOLED
        or settings.DATABASE_URL
    )
    if not database_url:
        print("error: DATABASE_ADMIN_URL or DATABASE_URL is required", file=sys.stderr)
        return 1
    result = seed(database_url, args.owner_email, args.owner_password, args.base_domain)
    print(result)
    return 0


if __name__ == "__main__":
    sys.exit(main())
