import os
import sys

import psycopg
from psycopg import sql

REVOKE_STATEMENTS = (
    "REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {}",
    "REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM {}",
    "REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM {}",
    "REVOKE ALL ON SCHEMA public FROM {}",
)

GRANT_STATEMENTS = (
    "GRANT USAGE ON SCHEMA public TO {}",
    "GRANT SELECT ON public.tenants, public.tenant_memberships TO {}",
    "GRANT SELECT, DELETE ON public.events TO {}",
    "GRANT INSERT (id, tenant_id, name, slug, description, delivery_mode, watermark_enabled, price_per_photo_cents, bundle_pricing, retention_days, expires_at) ON public.events TO {}",
    "GRANT UPDATE (name, slug, description, status, updated_at, drive_folder_id, drive_access_token, photo_count, faces_count, index_status, indexed_at, delivery_mode, watermark_enabled, price_per_photo_cents, bundle_pricing, retention_days, expires_at, search_count, zero_result_count, download_count) ON public.events TO {}",
    "GRANT SELECT ON public.tenant_branding TO {}",
    "GRANT INSERT (tenant_id, palette, colors, logo_png, tagline, instagram_url, category, listed_on_hub) ON public.tenant_branding TO {}",
    "GRANT UPDATE (palette, colors, logo_png, theme_version, tagline, instagram_url, category, listed_on_hub) ON public.tenant_branding TO {}",
    "GRANT SELECT, DELETE ON public.event_faces TO {}",
    "GRANT INSERT (id, tenant_id, event_id, file_id, file_name, download_url, thumbnail_url, encoding) ON public.event_faces TO {}",
    "GRANT SELECT, DELETE ON public.event_photos TO {}",
    "GRANT INSERT (tenant_id, event_id, file_id, source_type, file_name, storage_key_original, storage_key_thumb, storage_key_preview, storage_key_watermarked_thumb, storage_key_watermarked_preview, price_override_cents) ON public.event_photos TO {}",
    "GRANT UPDATE (file_name, storage_key_original, storage_key_thumb, storage_key_preview, storage_key_watermarked_thumb, storage_key_watermarked_preview, price_override_cents) ON public.event_photos TO {}",
    "GRANT SELECT ON public.photo_removal_requests TO {}",
    "GRANT INSERT (id, tenant_id, event_id, file_id, requester_contact, reason) ON public.photo_removal_requests TO {}",
    "GRANT UPDATE (status, resolved_at) ON public.photo_removal_requests TO {}",
    "GRANT SELECT ON public.orders TO {}",
    "GRANT INSERT (tenant_id, id, event_id, buyer_email, buyer_name, status, subtotal_cents, platform_fee_cents, total_cents, fee_passed_to_buyer, gateway_name, gateway_reference, pix_code) ON public.orders TO {}",
    "GRANT UPDATE (status, paid_at, gateway_reference, pix_code) ON public.orders TO {}",
    "GRANT SELECT ON public.order_items TO {}",
    "GRANT INSERT (tenant_id, order_id, event_id, file_id, file_name, unit_price_cents) ON public.order_items TO {}",
    "GRANT SELECT, DELETE ON public.download_grants TO {}",
    "GRANT INSERT (token_hash, tenant_id, order_id, event_id, expires_at) ON public.download_grants TO {}",
    "GRANT SELECT, DELETE ON public.drive_index_runs, public.drive_index_faces TO {}",
    "GRANT SELECT ON public.drive_index_files TO {}",
    "GRANT INSERT (tenant_id, event_id, id, folder_id, access_token) ON public.drive_index_runs TO {}",
    "GRANT UPDATE (state, access_token, dispatched_at) ON public.drive_index_runs TO {}",
    "GRANT INSERT (tenant_id, event_id, run_id, file_id, file_name, download_url, thumbnail_url) ON public.drive_index_files TO {}",
    "GRANT UPDATE (state, attempts, available_at, lease_token, error_code) ON public.drive_index_files TO {}",
    "GRANT INSERT (tenant_id, event_id, run_id, file_id, id, encoding) ON public.drive_index_faces TO {}",
    "GRANT SELECT ON public.users TO {}",
    "GRANT INSERT (id, google_subject, email, display_name) ON public.users TO {}",
    "GRANT UPDATE (google_subject, email, display_name) ON public.users TO {}",
    "GRANT SELECT, DELETE ON public.login_challenges TO {}",
    "GRANT INSERT (tenant_id, hostname, nonce_hash, expires_at) ON public.login_challenges TO {}",
    "GRANT SELECT ON public.app_sessions TO {}",
    "GRANT INSERT (token_hash, tenant_id, hostname, user_id, csrf_hash, expires_at) ON public.app_sessions TO {}",
    "GRANT UPDATE (revoked_at) ON public.app_sessions TO {}",
    "GRANT EXECUTE ON FUNCTION public.current_tenant_id() TO {}",
    "GRANT EXECUTE ON FUNCTION public.lookup_tenant_hostname(text) TO {}",
    "GRANT EXECUTE ON FUNCTION public.claim_tenant_invitations(uuid, uuid) TO {}",
    "GRANT EXECUTE ON FUNCTION public.list_public_hub_clients() TO {}",
    "GRANT EXECUTE ON FUNCTION public.list_drive_index_work() TO {}",
    "GRANT EXECUTE ON FUNCTION public.register_self_service_tenant(text, text, text, text, text, text, boolean) TO {}",
    "GRANT EXECUTE ON FUNCTION public.list_expired_events() TO {}",
)


def provision(database_url: str, runtime_role: str) -> None:
    with psycopg.connect(database_url) as connection:
        role = connection.execute(
            "SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = %s",
            (runtime_role,),
        ).fetchone()
        if role is None or any(role):
            raise ValueError("runtime role must exist and must not be superuser or BYPASSRLS")
        identifier = sql.Identifier(runtime_role)
        for statement in REVOKE_STATEMENTS + GRANT_STATEMENTS:
            connection.execute(sql.SQL(statement).format(identifier))


if __name__ == "__main__":
    provision(os.environ["DATABASE_URL"], sys.argv[1])
