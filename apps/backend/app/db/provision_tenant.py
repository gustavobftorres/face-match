import argparse
import os
import re
import sys
from uuid import UUID, uuid4

import psycopg
from psycopg.types.json import Jsonb

from app.api.tenant_context import _LABEL, _RESERVED
from app.services.branding import DEFAULT_PALETTE, PALETTES, THEME_KEYS
from app.services.password_service import hash_password

RESERVED_SLUGS = _RESERVED | {
    "app",
    "static",
    "assets",
    "cdn",
    "mail",
    "staging",
    "dev",
    "test",
    "root",
    "support",
    "status",
}
_SLUG = re.compile(r"^[a-z0-9]+(-[a-z0-9]+)*$")
_EMAIL = re.compile(r'^[^@\s,;<>()\[\]\\"]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\.[a-z]{2,}$')


def validate(name: str, slug: str, hostname: str, owner_email: str) -> tuple[str, str, str, str]:
    name = name.strip()
    if not 1 <= len(name) <= 120:
        raise ValueError("name must be 1-120 characters")
    if not 3 <= len(slug) <= 40 or not _SLUG.fullmatch(slug) or slug in RESERVED_SLUGS:
        raise ValueError("slug must be 3-40 chars of a-z, 0-9 and single hyphens, and not reserved")
    labels = hostname.split(".")
    if (
        hostname != hostname.lower()
        or not hostname.isascii()
        or len(hostname) > 253
        or len(labels) < 2
        or any(not _LABEL.fullmatch(label) for label in labels)
        or labels[0] in RESERVED_SLUGS
    ):
        raise ValueError(
            "hostname must be a lowercase DNS name with at least two labels and a non-reserved first label"
        )
    email = owner_email.strip().lower()
    if len(email) > 254 or not _EMAIL.fullmatch(email):
        raise ValueError("owner email is invalid")
    return name, slug, hostname, email


def provision(
    database_url: str,
    name: str,
    slug: str,
    hostname: str,
    owner_email: str,
    invitation_days: int = 7,
    existing_tenant_id: str | None = None,
    theme_key: str | None = None,
    tagline: str | None = None,
    instagram_url: str | None = None,
    owner_password: str | None = None,
) -> dict:
    name, slug, hostname, owner_email = validate(name, slug, hostname, owner_email)
    if not 1 <= invitation_days <= 30:
        raise ValueError("invitation days must be between 1 and 30")
    if existing_tenant_id is not None:
        try:
            existing_tenant_id = str(UUID(existing_tenant_id))
        except ValueError:
            raise ValueError("existing tenant id must be a UUID") from None
    resolved_theme = theme_key if theme_key in THEME_KEYS else "custom"
    resolved_palette = resolved_theme if resolved_theme in PALETTES else DEFAULT_PALETTE
    password_hash = hash_password(owner_password) if owner_password else None

    with psycopg.connect(database_url) as conn:
        with conn.transaction():
            flags = conn.execute(
                "SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user"
            ).fetchone()
            if not flags or not flags[0]:
                raise ValueError("provisioning requires the migration-owner role (superuser or BYPASSRLS)")
            conn.execute("SELECT pg_advisory_xact_lock(759346183)")
            created = (
                conn.execute(
                    "INSERT INTO tenants (id, name, slug) VALUES (%s, %s, %s) ON CONFLICT (slug) DO NOTHING",
                    (uuid4(), name, slug),
                ).rowcount
                == 1
            )
            tenant_id, status = conn.execute("SELECT id, status FROM tenants WHERE slug = %s", (slug,)).fetchone()
            tenant_id_text = str(tenant_id)
            if status != "active":
                raise ValueError("tenant is suspended; refusing to provision it")
            domain = conn.execute("SELECT tenant_id FROM tenant_domains WHERE hostname = %s", (hostname,)).fetchone()
            if domain and domain[0] != tenant_id:
                raise ValueError("hostname already belongs to another tenant")
            confirmed = existing_tenant_id is not None
            if not created:
                if confirmed and existing_tenant_id != tenant_id_text:
                    raise ValueError("existing tenant id does not match the tenant with this slug")
                if not confirmed:
                    live = (
                        domain
                        and conn.execute(
                            """SELECT 1 FROM tenant_invitations i WHERE i.tenant_id = %s AND i.email = %s
                               AND i.claimed_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
                           UNION ALL SELECT 1 FROM tenant_memberships m JOIN users u ON u.id = m.user_id
                               WHERE m.tenant_id = %s AND m.role = 'owner' AND lower(u.email) = %s""",
                            (tenant_id, owner_email, tenant_id, owner_email),
                        ).fetchone()
                    )
                    if not live:
                        raise ValueError(
                            "slug already exists; this would add a hostname or owner, or revive an expired, revoked or "
                            "claimed invitation. Re-run with --existing-tenant-id <uuid> if that is intended"
                        )
                    return {
                        "created": False,
                        "tenant_id": tenant_id_text,
                        "slug": slug,
                        "hostname": hostname,
                        "status": status,
                        "owner_invited": False,
                    }
            if not domain:
                conn.execute(
                    "INSERT INTO tenant_domains (id, tenant_id, hostname) VALUES (%s, %s, %s)",
                    (uuid4(), tenant_id, hostname),
                )
            has_theme_columns = bool(
                conn.execute(
                    """SELECT 1 FROM information_schema.columns
                       WHERE table_schema = 'public' AND table_name = 'tenant_branding' AND column_name = 'theme_key'"""
                ).fetchone()
            )
            if has_theme_columns:
                conn.execute(
                    """INSERT INTO tenant_branding (tenant_id, palette, colors, theme_key, tagline, instagram_url)
                       VALUES (%s, %s, %s, %s, %s, %s)
                       ON CONFLICT (tenant_id) DO UPDATE SET
                           theme_key = CASE WHEN %s::boolean THEN EXCLUDED.theme_key ELSE tenant_branding.theme_key END,
                           tagline = COALESCE(%s::text, tenant_branding.tagline),
                           instagram_url = COALESCE(%s::text, tenant_branding.instagram_url),
                           palette = CASE WHEN %s::boolean THEN EXCLUDED.palette ELSE tenant_branding.palette END,
                           colors = CASE WHEN %s::boolean THEN EXCLUDED.colors ELSE tenant_branding.colors END""",
                    (
                        tenant_id,
                        resolved_palette,
                        Jsonb(PALETTES[resolved_palette]),
                        resolved_theme,
                        tagline,
                        instagram_url,
                        theme_key is not None,
                        tagline,
                        instagram_url,
                        theme_key is not None,
                        theme_key is not None,
                    ),
                )
            else:
                conn.execute(
                    "INSERT INTO tenant_branding (tenant_id, palette, colors) VALUES (%s, %s, %s) ON CONFLICT (tenant_id) DO NOTHING",
                    (tenant_id, resolved_palette, Jsonb(PALETTES[resolved_palette])),
                )
            if password_hash is not None:
                existing_user = conn.execute("SELECT id FROM users WHERE lower(email) = %s", (owner_email,)).fetchone()
                if existing_user:
                    user_id = existing_user[0]
                    conn.execute("UPDATE users SET password_hash = %s WHERE id = %s", (password_hash, user_id))
                else:
                    user_id = uuid4()
                    conn.execute(
                        "INSERT INTO users (id, email, display_name, password_hash) VALUES (%s, %s, %s, %s)",
                        (user_id, owner_email, f"{name} Admin", password_hash),
                    )
                conn.execute(
                    """INSERT INTO tenant_memberships (tenant_id, user_id, role)
                       VALUES (%s, %s, 'owner')
                       ON CONFLICT (tenant_id, user_id) DO UPDATE SET role = 'owner'""",
                    (tenant_id, user_id),
                )
            already_owner = conn.execute(
                """SELECT 1 FROM tenant_memberships m JOIN users u ON u.id = m.user_id
                   WHERE m.tenant_id = %s AND m.role = 'owner' AND lower(u.email) = %s""",
                (tenant_id, owner_email),
            ).fetchone()
            invited = False
            if not already_owner:
                conn.execute(
                    "UPDATE tenant_invitations SET revoked_at = now() WHERE tenant_id = %s AND email <> %s AND claimed_at IS NULL AND revoked_at IS NULL",
                    (tenant_id, owner_email),
                )
                conn.execute(
                    """INSERT INTO tenant_invitations (tenant_id, email, role, expires_at)
                       VALUES (%s, %s, 'owner', now() + make_interval(days => %s))
                       ON CONFLICT (tenant_id, email) DO UPDATE SET expires_at = EXCLUDED.expires_at, claimed_at = NULL, claimed_by = NULL, revoked_at = NULL""",
                    (tenant_id, owner_email, invitation_days),
                )
                invited = True
    return {
        "created": created,
        "tenant_id": tenant_id_text,
        "slug": slug,
        "hostname": hostname,
        "status": status,
        "owner_invited": invited,
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Provision a tenant, hostname, branding, and owner access")
    parser.add_argument("--name", required=True)
    parser.add_argument("--slug", required=True)
    parser.add_argument("--hostname", required=True)
    parser.add_argument("--owner-email", required=True)
    parser.add_argument("--invitation-days", type=int, default=7)
    parser.add_argument("--existing-tenant-id")
    parser.add_argument("--theme-key", choices=sorted(THEME_KEYS))
    parser.add_argument("--tagline")
    parser.add_argument("--instagram-url")
    parser.add_argument("--owner-password")
    args = parser.parse_args(argv)
    try:
        result = provision(
            os.environ["DATABASE_URL"],
            args.name,
            args.slug,
            args.hostname,
            args.owner_email,
            args.invitation_days,
            args.existing_tenant_id,
            theme_key=args.theme_key,
            tagline=args.tagline,
            instagram_url=args.instagram_url,
            owner_password=args.owner_password,
        )
    except (ValueError, KeyError) as error:
        print(f"error: {error if isinstance(error, ValueError) else 'DATABASE_URL is required'}", file=sys.stderr)
        return 1
    print(result)
    return 0


if __name__ == "__main__":
    sys.exit(main())
