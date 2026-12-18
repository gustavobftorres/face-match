import os
import re
import unicodedata
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from typing import Literal
from uuid import UUID, uuid4

import psycopg
from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from google.auth.exceptions import RefreshError
from googleapiclient.errors import HttpError as DriveHttpError
from psycopg.types.json import Jsonb
from pydantic import BaseModel, ConfigDict, Field, field_validator
from starlette.concurrency import run_in_threadpool

from app.api.app_session import authenticated, require_csrf
from app.api.tenant_context import tenant_id_for_host
from app.core.config import settings
from app.db.session import tenant_session
from app.services import drive_index_store
from app.services.brand_palette import CUSTOM_PALETTE, InvalidColors, normalize_colors, suggest_palette
from app.services.branding import MAX_LOGO_UPLOAD_BYTES, PALETTES, InvalidLogo, logo_token, process_logo
from app.services.drive_index_store import RUN_SUMMARY, RunKey
from app.services.drive_service import extract_folder_id, list_drive_files, list_public_drive_folder
from app.services.event_face_store import event_face_store, vector_to_pg_literal
from app.services.event_recognition import encode_event_photo
from app.services.image_cache_service import IMAGE_VARIANT_WIDTHS
from app.services.payment_gateway import normalize_bundle_pricing
from app.services.storage_service import (
    MAX_DIRECT_UPLOAD_BYTES,
    build_storage_key,
    render_jpeg_variant,
    storage_service,
)


class SafeValidationRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def safe(request: Request):
            try:
                return await handler(request)
            except RequestValidationError as error:
                detail = [
                    {"loc": list(item.get("loc", ())), "msg": str(item.get("msg", "")), "type": item.get("type", "")}
                    for item in error.errors()
                ]
                return JSONResponse({"detail": detail}, status_code=422)

        return safe


router = APIRouter(prefix="/admin", route_class=SafeValidationRoute)
SLUG = r"^[a-z0-9]+(-[a-z0-9]+)*$"
CATEGORY_PATTERN = r"^(esportes|festas|comunidades|corporativo)$"
EVENT_COLUMNS = (
    "id, name, slug, status, description, drive_folder_id, photo_count, faces_count, index_status, "
    "indexed_at, created_at, updated_at, delivery_mode, watermark_enabled, price_per_photo_cents, "
    "bundle_pricing, retention_days, expires_at, search_count, zero_result_count, download_count"
)
EVENT_KEYS = (
    "id",
    "name",
    "slug",
    "status",
    "description",
    "drive_folder_id",
    "photo_count",
    "faces_count",
    "index_status",
    "indexed_at",
    "created_at",
    "updated_at",
    "delivery_mode",
    "watermark_enabled",
    "price_per_photo_cents",
    "bundle_pricing",
    "retention_days",
    "expires_at",
    "search_count",
    "zero_result_count",
    "download_count",
)
ORDERS_SUMMARY = (
    "(SELECT count(*) FROM orders o WHERE o.tenant_id = events.tenant_id AND o.event_id = events.id AND o.status = 'paid'), "
    "(SELECT COALESCE(sum(o.subtotal_cents), 0) FROM orders o WHERE o.tenant_id = events.tenant_id AND o.event_id = events.id AND o.status = 'paid'), "
    "(SELECT count(*) FROM photo_removal_requests r WHERE r.tenant_id = events.tenant_id AND r.event_id = events.id AND r.status = 'pending')"
)
EVENT_WITH_RUN = f"{EVENT_COLUMNS}, {RUN_SUMMARY}, {ORDERS_SUMMARY}"
NO_STORE = {"Cache-Control": "private, no-store"}


@contextmanager
def admin_session(auth):
    tid, uid = auth[:2]
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        role = conn.execute(
            "SELECT role FROM tenant_memberships WHERE tenant_id = %s AND user_id = %s AND role IN ('owner','admin')",
            (tid, uid),
        ).fetchone()
        if not role:
            raise HTTPException(403, "Administrator access required")
        yield conn, tid, role[0]


def event_json(row):
    keys = (
        *EVENT_KEYS,
        "drive_index_run",
        "orders_paid_count",
        "revenue_cents",
        "pending_removals_count",
    )
    data = dict(zip(keys, row, strict=True))
    data["id"] = str(data["id"])
    data["indexed_at"] = data["indexed_at"].isoformat() if data["indexed_at"] else None
    data["expires_at"] = data["expires_at"].isoformat() if data["expires_at"] else None
    data["created_at"], data["updated_at"] = data["created_at"].isoformat(), data["updated_at"].isoformat()
    data["watermark_enabled"] = bool(data["watermark_enabled"])
    data["price_per_photo_cents"] = int(data["price_per_photo_cents"] or 0)
    data["bundle_pricing"] = data["bundle_pricing"] or []
    data["retention_days"] = int(data["retention_days"] or 90)
    data["search_count"] = int(data["search_count"] or 0)
    data["zero_result_count"] = int(data["zero_result_count"] or 0)
    data["download_count"] = int(data["download_count"] or 0)
    data["orders_paid_count"] = int(data["orders_paid_count"] or 0)
    data["revenue_cents"] = int(data["revenue_cents"] or 0)
    data["pending_removals_count"] = int(data["pending_removals_count"] or 0)
    return data


def clean_text(value, *, multiline=False):
    if value is None:
        return None
    value = value.strip()
    allowed = "\n\t" if multiline else ""
    if any(unicodedata.category(c) == "Cs" or (unicodedata.category(c) == "Cc" and c not in allowed) for c in value):
        raise ValueError("control or invalid characters are not allowed")
    if not any(unicodedata.category(c)[0] not in "CZ" for c in value):
        return ""
    return value


class EventFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    @field_validator("name", check_fields=False)
    @classmethod
    def _name(cls, value):
        value = clean_text(value)
        if value is not None and not value:
            raise ValueError("name must not be blank")
        return value

    @field_validator("description", check_fields=False)
    @classmethod
    def _description(cls, value):
        return clean_text(value, multiline=True) or None

    @field_validator("bundle_pricing", check_fields=False)
    @classmethod
    def _bundle_pricing(cls, value):
        if value is None:
            return None
        return normalize_bundle_pricing(value)


class EventCreate(EventFields):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(min_length=1, max_length=63, pattern=SLUG)
    description: str | None = Field(default=None, max_length=2000)
    delivery_mode: Literal["free", "paid"] = "free"
    watermark_enabled: bool = False
    price_per_photo_cents: int = Field(default=0, ge=0, le=10_000_000)
    bundle_pricing: list[dict] = Field(default_factory=list)
    retention_days: int = Field(default=90, ge=1, le=3650)


class EventUpdate(EventFields):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    slug: str | None = Field(default=None, min_length=1, max_length=63, pattern=SLUG)
    description: str | None = Field(default=None, max_length=2000)
    delivery_mode: Literal["free", "paid"] | None = None
    watermark_enabled: bool | None = None
    price_per_photo_cents: int | None = Field(default=None, ge=0, le=10_000_000)
    bundle_pricing: list[dict] | None = None
    retention_days: int | None = Field(default=None, ge=1, le=3650)


class EventDriveIndexRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    drive_link: str = Field(min_length=5, max_length=500)
    access_token: str | None = Field(default=None, max_length=4096)


class ResolveRemovalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["remove_photo", "dismiss"]


@router.get("/access")
def access(response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (_, _tid, role):
        pass
    response.headers.update(NO_STORE)
    return {"role": role}


@router.get("/events")
def list_events(response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, _tid, _role):
        rows = conn.execute(f"SELECT {EVENT_WITH_RUN} FROM events ORDER BY created_at DESC, id DESC").fetchall()
    response.headers.update(NO_STORE)
    return {"events": [event_json(row) for row in rows]}


@router.get("/events/{event_id}")
def get_event(event_id: UUID, response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, _tid, _role):
        row = conn.execute(f"SELECT {EVENT_WITH_RUN} FROM events WHERE id = %s", (event_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Not found")
    response.headers.update(NO_STORE)
    return event_json(row)


@router.post("/events", status_code=201)
def create_event(body: EventCreate, request: Request, response: Response, auth=Depends(authenticated)):
    require_csrf(request, auth)
    watermark = True if body.delivery_mode == "paid" else body.watermark_enabled
    expires_at = datetime.now(UTC) + timedelta(days=body.retention_days)
    try:
        with admin_session(auth) as (conn, tid, _role):
            row = conn.execute(
                f"""INSERT INTO events (
                        id, tenant_id, name, slug, description,
                        delivery_mode, watermark_enabled, price_per_photo_cents,
                        bundle_pricing, retention_days, expires_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s)
                    RETURNING {EVENT_WITH_RUN}""",
                (
                    uuid4(),
                    tid,
                    body.name,
                    body.slug,
                    body.description,
                    body.delivery_mode,
                    watermark,
                    body.price_per_photo_cents,
                    Jsonb(body.bundle_pricing or []),
                    body.retention_days,
                    expires_at,
                ),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "Event slug already in use") from None
    response.headers.update(NO_STORE)
    return event_json(row)


@router.patch("/events/{event_id}")
def update_event(event_id: UUID, body: EventUpdate, request: Request, response: Response, auth=Depends(authenticated)):
    require_csrf(request, auth)
    changes = body.model_dump(exclude_unset=True)
    if (
        not changes
        or ("name" in changes and changes["name"] is None)
        or ("slug" in changes and changes["slug"] is None)
        or ("delivery_mode" in changes and changes["delivery_mode"] is None)
        or ("retention_days" in changes and changes["retention_days"] is None)
    ):
        raise HTTPException(422, "Nothing to update")
    if changes.get("delivery_mode") == "paid":
        changes["watermark_enabled"] = True
    if "bundle_pricing" in changes:
        changes["bundle_pricing"] = Jsonb(changes["bundle_pricing"] or [])
    if "retention_days" in changes:
        changes["expires_at"] = datetime.now(UTC) + timedelta(days=changes["retention_days"])
    assignments = ", ".join(f"{column} = %s" for column in changes)
    try:
        with admin_session(auth) as (conn, _tid, _role):
            row = conn.execute(
                f"UPDATE events SET {assignments}, updated_at = now() WHERE id = %s RETURNING {EVENT_WITH_RUN}",
                (*changes.values(), event_id),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "Event slug already in use") from None
    if not row:
        raise HTTPException(404, "Not found")
    response.headers.update(NO_STORE)
    return event_json(row)


@router.delete("/events/{event_id}", status_code=204)
def delete_event(event_id: UUID, request: Request, response: Response, auth=Depends(authenticated)):
    require_csrf(request, auth)
    with admin_session(auth) as (conn, _tid, _role):
        deleted = conn.execute("DELETE FROM events WHERE id = %s RETURNING id", (event_id,)).fetchone()
    if not deleted:
        raise HTTPException(404, "Not found")
    response.headers.update(NO_STORE)


def require_admin_event(auth, event_id: UUID) -> None:
    with admin_session(auth) as (conn, _tid, _role):
        if not conn.execute("SELECT 1 FROM events WHERE id = %s", (event_id,)).fetchone():
            raise HTTPException(404, "Not found")


def accept_drive_run(auth, event_id: UUID, folder_id: str, access_token: str | None, files: list[dict]):
    with admin_session(auth) as (conn, tid, _role):
        if not drive_index_store.lock_event(conn, tid, event_id):
            raise HTTPException(404, "Not found")
        drive_index_store.start_run(conn, tid, event_id, folder_id, access_token, files)
        return conn.execute(f"SELECT {EVENT_WITH_RUN} FROM events WHERE id = %s", (event_id,)).fetchone()


@router.post("/events/{event_id}/drive")
async def index_event_drive(
    event_id: UUID,
    body: EventDriveIndexRequest,
    request: Request,
    response: Response,
    auth=Depends(authenticated),
):
    require_csrf(request, auth)
    await run_in_threadpool(require_admin_event, auth, event_id)

    try:
        folder_id = extract_folder_id(body.drive_link)
        access_token = (body.access_token or "").strip() or None
        if access_token:
            files = await run_in_threadpool(list_drive_files, body.drive_link, access_token)
        else:
            _, files = await run_in_threadpool(list_public_drive_folder, body.drive_link)
        if not files:
            raise HTTPException(404, "No images found in the specified Google Drive folder")
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(404, str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(401, str(exc)) from exc
    except RefreshError:
        raise HTTPException(401, "Google authentication expired") from None
    except DriveHttpError as exc:
        raise HTTPException(exc.status_code, f"Google Drive error: {exc.reason}") from exc

    distinct_files = list({file["id"]: file for file in files}.values())
    row = await run_in_threadpool(accept_drive_run, auth, event_id, folder_id, access_token, distinct_files)

    response.headers.update(NO_STORE)
    return {
        "event": event_json(row),
        "total_files": len(distinct_files),
        "message": f"Indexação iniciada para {len(distinct_files)} foto(s) do Google Drive.",
    }


def _get_upload_target(auth, event_id: UUID) -> tuple[UUID, str, bool, str]:
    with admin_session(auth) as (conn, tid, _role):
        row = conn.execute(
            """SELECT e.delivery_mode, e.watermark_enabled, t.name
               FROM events e JOIN tenants t ON t.id = e.tenant_id
               WHERE e.id = %s""",
            (event_id,),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Not found")
    return tid, row[0], bool(row[1]), row[2]


def _process_direct_photo(
    tid: UUID,
    event_id: UUID,
    file_name: str,
    raw_bytes: bytes,
    needs_watermark: bool,
    watermark_label: str,
) -> dict:
    file_id = f"up_{uuid4().hex[:16]}"
    safe_name = os.path.basename(file_name or f"{file_id}.jpg")[:180] or f"{file_id}.jpg"
    thumb_bytes = render_jpeg_variant(raw_bytes, IMAGE_VARIANT_WIDTHS["thumb"], 82)
    preview_bytes = render_jpeg_variant(raw_bytes, IMAGE_VARIANT_WIDTHS["preview"], 84)
    key_original = storage_service.put_bytes(build_storage_key(tid, event_id, file_id, "original"), raw_bytes)
    key_thumb = storage_service.put_bytes(build_storage_key(tid, event_id, file_id, "thumb"), thumb_bytes)
    key_preview = storage_service.put_bytes(build_storage_key(tid, event_id, file_id, "preview"), preview_bytes)
    key_wm_thumb = None
    key_wm_preview = None
    if needs_watermark:
        wm_thumb = render_jpeg_variant(raw_bytes, IMAGE_VARIANT_WIDTHS["thumb"], 82, watermark_label)
        wm_preview = render_jpeg_variant(raw_bytes, IMAGE_VARIANT_WIDTHS["preview"], 84, watermark_label)
        key_wm_thumb = storage_service.put_bytes(build_storage_key(tid, event_id, file_id, "wm_thumb"), wm_thumb)
        key_wm_preview = storage_service.put_bytes(build_storage_key(tid, event_id, file_id, "wm_preview"), wm_preview)
    encodings = encode_event_photo(raw_bytes)
    return {
        "file_id": file_id,
        "file_name": safe_name,
        "key_original": key_original,
        "key_thumb": key_thumb,
        "key_preview": key_preview,
        "key_wm_thumb": key_wm_thumb,
        "key_wm_preview": key_wm_preview,
        "vectors": [vector_to_pg_literal(enc) for enc in encodings],
    }


def _persist_direct_photos(auth, event_id: UUID, processed: list[dict]):
    with admin_session(auth) as (conn, tid, _role):
        if not drive_index_store.lock_event(conn, tid, event_id):
            raise HTTPException(404, "Not found")
        for item in processed:
            conn.execute(
                """INSERT INTO event_photos (
                       tenant_id, event_id, file_id, source_type, file_name,
                       storage_key_original, storage_key_thumb, storage_key_preview,
                       storage_key_watermarked_thumb, storage_key_watermarked_preview
                   )
                   VALUES (%s, %s, %s, 'upload', %s, %s, %s, %s, %s, %s)""",
                (
                    tid,
                    event_id,
                    item["file_id"],
                    item["file_name"],
                    item["key_original"],
                    item["key_thumb"],
                    item["key_preview"],
                    item["key_wm_thumb"],
                    item["key_wm_preview"],
                ),
            )
            if item["vectors"]:
                with conn.cursor() as cur:
                    cur.executemany(
                        """INSERT INTO event_faces (
                               id, tenant_id, event_id, file_id, file_name, download_url, thumbnail_url, encoding
                           )
                           VALUES (%s, %s, %s, %s, %s, NULL, NULL, %s::vector)""",
                        [(uuid4(), tid, event_id, item["file_id"], item["file_name"], vec) for vec in item["vectors"]],
                    )
        row = conn.execute(
            f"""UPDATE events
                SET photo_count = GREATEST(
                        (SELECT count(DISTINCT file_id) FROM event_photos WHERE tenant_id = %s AND event_id = %s),
                        (SELECT count(DISTINCT file_id) FROM event_faces WHERE tenant_id = %s AND event_id = %s)
                    ),
                    faces_count = (SELECT count(*) FROM event_faces WHERE tenant_id = %s AND event_id = %s),
                    index_status = 'ready',
                    indexed_at = now(),
                    updated_at = now()
                WHERE id = %s
                RETURNING {EVENT_WITH_RUN}""",
            (tid, event_id, tid, event_id, tid, event_id, event_id),
        ).fetchone()
    return row


@router.post("/events/{event_id}/photos", status_code=201)
async def upload_event_photos(
    event_id: UUID,
    request: Request,
    response: Response,
    files: list[UploadFile] = File(...),
    auth=Depends(authenticated),
):
    require_csrf(request, auth)
    if not files or len(files) > 20:
        raise HTTPException(422, "Envie entre 1 e 20 fotos por vez.")
    tid, delivery_mode, watermark_enabled, tenant_name = await run_in_threadpool(_get_upload_target, auth, event_id)
    needs_watermark = delivery_mode == "paid" or watermark_enabled

    processed: list[dict] = []
    failed: list[dict] = []
    for upload in files:
        raw = await upload.read(MAX_DIRECT_UPLOAD_BYTES + 1)
        if not raw or len(raw) > MAX_DIRECT_UPLOAD_BYTES:
            failed.append({"file_name": upload.filename or "foto", "error": "file_too_large"})
            continue
        try:
            item = await run_in_threadpool(
                _process_direct_photo,
                tid,
                event_id,
                upload.filename or "foto.jpg",
                raw,
                needs_watermark,
                tenant_name,
            )
            processed.append(item)
        except Exception:
            failed.append({"file_name": upload.filename or "foto", "error": "invalid_image"})

    if not processed:
        raise HTTPException(422, "Nenhuma imagem válida pôde ser processada.")

    row = await run_in_threadpool(_persist_direct_photos, auth, event_id, processed)
    response.headers.update(NO_STORE)
    return {
        "event": event_json(row),
        "uploaded": [
            {"file_id": item["file_id"], "file_name": item["file_name"], "faces_count": len(item["vectors"])}
            for item in processed
        ],
        "failed": failed,
    }


@router.get("/events/{event_id}/photos")
def list_event_photos(event_id: UUID, response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, tid, _role):
        if not conn.execute("SELECT 1 FROM events WHERE id = %s", (event_id,)).fetchone():
            raise HTTPException(404, "Not found")
        rows = conn.execute(
            """WITH face_counts AS (
                   SELECT file_id, min(file_name) AS file_name, count(*) AS faces_count
                   FROM event_faces
                   WHERE tenant_id = %s AND event_id = %s
                   GROUP BY file_id
               ),
               event_media AS (
                   SELECT file_id, file_name, source_type
                   FROM event_photos
                   WHERE tenant_id = %s AND event_id = %s
               )
               SELECT COALESCE(p.file_id, fc.file_id) AS file_id,
                      COALESCE(p.file_name, fc.file_name) AS file_name,
                      COALESCE(p.source_type, 'drive') AS source_type,
                      COALESCE(fc.faces_count, 0) AS faces_count
               FROM event_media p
               FULL OUTER JOIN face_counts fc ON fc.file_id = p.file_id
               ORDER BY file_name ASC, file_id ASC
               LIMIT 200""",
            (tid, event_id, tid, event_id),
        ).fetchall()
    response.headers.update(NO_STORE)
    return {
        "photos": [{"file_id": r[0], "file_name": r[1], "source_type": r[2], "faces_count": int(r[3])} for r in rows]
    }


@router.delete("/events/{event_id}/photos/{file_id}")
def delete_admin_event_photo(
    event_id: UUID,
    file_id: str,
    request: Request,
    response: Response,
    auth=Depends(authenticated),
):
    require_csrf(request, auth)
    if not re.fullmatch(r"[A-Za-z0-9_-]+", file_id):
        raise HTTPException(400, "Invalid file ID")
    with admin_session(auth) as (conn, tid, _role):
        if not drive_index_store.lock_event(conn, tid, event_id):
            raise HTTPException(404, "Not found")
        deleted = event_face_store.delete_event_photo(conn, tid, event_id, file_id)
        if not deleted:
            raise HTTPException(404, "Photo not found")
        row = conn.execute(f"SELECT {EVENT_WITH_RUN} FROM events WHERE id = %s", (event_id,)).fetchone()
    response.headers.update(NO_STORE)
    return event_json(row)


@router.get("/events/{event_id}/removal-requests")
def list_event_removal_requests(event_id: UUID, response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, _tid, _role):
        if not conn.execute("SELECT 1 FROM events WHERE id = %s", (event_id,)).fetchone():
            raise HTTPException(404, "Not found")
        rows = conn.execute(
            """SELECT id, file_id, requester_contact, reason, status, created_at, resolved_at
               FROM photo_removal_requests
               WHERE event_id = %s
               ORDER BY created_at DESC""",
            (event_id,),
        ).fetchall()
    response.headers.update(NO_STORE)
    return {
        "requests": [
            {
                "id": str(r[0]),
                "file_id": r[1],
                "requester_contact": r[2],
                "reason": r[3],
                "status": r[4],
                "created_at": r[5].isoformat() if r[5] else None,
                "resolved_at": r[6].isoformat() if r[6] else None,
            }
            for r in rows
        ]
    }


@router.post("/events/{event_id}/removal-requests/{request_id}/resolve")
def resolve_event_removal_request(
    event_id: UUID,
    request_id: UUID,
    body: ResolveRemovalRequest,
    request: Request,
    response: Response,
    auth=Depends(authenticated),
):
    require_csrf(request, auth)
    with admin_session(auth) as (conn, tid, _role):
        req_row = conn.execute(
            """SELECT file_id, status FROM photo_removal_requests
               WHERE id = %s AND event_id = %s""",
            (request_id, event_id),
        ).fetchone()
        if not req_row:
            raise HTTPException(404, "Not found")
        file_id, _status = req_row
        if body.action == "remove_photo":
            event_face_store.delete_event_photo(conn, tid, event_id, file_id)
            conn.execute(
                """UPDATE photo_removal_requests
                   SET status = 'resolved', resolved_at = now()
                   WHERE id = %s AND event_id = %s""",
                (request_id, event_id),
            )
            final_status = "resolved"
        else:
            conn.execute(
                """UPDATE photo_removal_requests
                   SET status = 'dismissed', resolved_at = now()
                   WHERE id = %s AND event_id = %s""",
                (request_id, event_id),
            )
            final_status = "dismissed"
    response.headers.update(NO_STORE)
    return {"id": str(request_id), "status": final_status}


@router.get("/events/{event_id}/orders")
def list_event_orders(event_id: UUID, response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, _tid, _role):
        if not conn.execute("SELECT 1 FROM events WHERE id = %s", (event_id,)).fetchone():
            raise HTTPException(404, "Not found")
        rows = conn.execute(
            """SELECT o.id, o.buyer_email, o.buyer_name, o.status, o.subtotal_cents,
                      o.platform_fee_cents, o.total_cents, o.created_at, o.paid_at,
                      (SELECT count(*) FROM order_items i WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id)
               FROM orders o
               WHERE o.event_id = %s
               ORDER BY o.created_at DESC
               LIMIT 100""",
            (event_id,),
        ).fetchall()
    response.headers.update(NO_STORE)
    return {
        "orders": [
            {
                "order_id": str(r[0]),
                "buyer_email": r[1],
                "buyer_name": r[2],
                "status": r[3],
                "subtotal_cents": int(r[4]),
                "platform_fee_cents": int(r[5]),
                "total_cents": int(r[6]),
                "created_at": r[7].isoformat() if r[7] else None,
                "paid_at": r[8].isoformat() if r[8] else None,
                "items_count": int(r[9]),
            }
            for r in rows
        ]
    }


class DriveRetryRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    access_token: str | None = Field(default=None, max_length=4096)


@router.get("/events/{event_id}/drive/{run_id}/failures")
def get_drive_failures(event_id: UUID, run_id: UUID, response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, tid, _role):
        files = drive_index_store.failed_files(conn, RunKey(tid, event_id, run_id))
    if files is None:
        raise HTTPException(404, "Not found")
    response.headers.update(NO_STORE)
    return {"files": files}


@router.post("/events/{event_id}/drive/{run_id}/retry")
def retry_drive_run(
    event_id: UUID,
    run_id: UUID,
    body: DriveRetryRequest,
    request: Request,
    response: Response,
    auth=Depends(authenticated),
):
    require_csrf(request, auth)
    with admin_session(auth) as (conn, tid, _role):
        if not drive_index_store.lock_event(conn, tid, event_id):
            raise HTTPException(404, "Not found")
        if not drive_index_store.retry_run(
            conn, RunKey(tid, event_id, run_id), (body.access_token or "").strip() or None
        ):
            raise HTTPException(409, "Import is no longer current or has no completed failures to retry")
        row = conn.execute(f"SELECT {EVENT_WITH_RUN} FROM events WHERE id = %s", (event_id,)).fetchone()
    response.headers.update(NO_STORE)
    return event_json(row)


def transition(event_id: UUID, target: str, allowed_from: tuple, request: Request, response: Response, auth):
    require_csrf(request, auth)
    with admin_session(auth) as (conn, _tid, _role):
        row = conn.execute(
            f"UPDATE events SET status = %s, updated_at = now() WHERE id = %s AND status = ANY(%s) RETURNING {EVENT_WITH_RUN}",
            (target, event_id, list(allowed_from)),
        ).fetchone()
        if not row and not conn.execute("SELECT 1 FROM events WHERE id = %s", (event_id,)).fetchone():
            raise HTTPException(404, "Not found")
    if not row:
        raise HTTPException(409, f"Event cannot move to {target} from its current status")
    response.headers.update(NO_STORE)
    return event_json(row)


@router.post("/events/{event_id}/publish")
def publish_event(event_id: UUID, request: Request, response: Response, auth=Depends(authenticated)):
    return transition(event_id, "published", ("draft", "closed"), request, response, auth)


@router.post("/events/{event_id}/unpublish")
def unpublish_event(event_id: UUID, request: Request, response: Response, auth=Depends(authenticated)):
    return transition(event_id, "draft", ("published",), request, response, auth)


@router.post("/events/{event_id}/close")
def close_event(event_id: UUID, request: Request, response: Response, auth=Depends(authenticated)):
    return transition(event_id, "closed", ("draft", "published"), request, response, auth)


def logo_url(tid, version: int) -> str:
    return f"/api/v1/tenant/logo/{logo_token(tid, version)}.png"


def branding_json(row, tid):
    palette, colors, has_logo, version, theme_key, tagline, instagram_url, category, listed_on_hub = row
    return {
        "palette": palette,
        "colors": colors or {},
        "logo_url": logo_url(tid, version) if has_logo else None,
        "theme_version": version,
        "theme_key": theme_key or "custom",
        "tagline": tagline,
        "instagram_url": instagram_url,
        "category": category or "comunidades",
        "listed_on_hub": bool(listed_on_hub),
        "palettes": {key: value for key, value in PALETTES.items()},
    }


def read_branding(conn, tid):
    row = conn.execute(
        """SELECT palette, colors, logo_png IS NOT NULL, theme_version, theme_key,
                  tagline, instagram_url, category, listed_on_hub
           FROM tenant_branding WHERE tenant_id = %s""",
        (tid,),
    ).fetchone()
    return row or (None, {}, False, 1, "custom", None, None, "comunidades", True)


class BrandingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    palette: str | None = Field(default=None, min_length=1, max_length=32)
    colors: dict[str, str] | None = None
    tagline: str | None = Field(default=None, max_length=240)
    instagram_url: str | None = Field(default=None, max_length=255)
    category: str | None = Field(default=None, pattern=CATEGORY_PATTERN)
    listed_on_hub: bool | None = None

    @field_validator("tagline")
    @classmethod
    def _tagline(cls, value):
        return clean_text(value) or None

    @field_validator("instagram_url")
    @classmethod
    def _instagram(cls, value):
        cleaned = clean_text(value)
        if not cleaned:
            return None
        if not cleaned.startswith(("https://", "http://")):
            raise ValueError("instagram_url must start with https:// or http://")
        return cleaned


@router.get("/branding")
def get_branding(response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, tid, _role):
        row = read_branding(conn, tid)
    response.headers.update(NO_STORE)
    return branding_json(row, tid)


@router.put("/branding")
def update_branding(body: BrandingUpdate, request: Request, response: Response, auth=Depends(authenticated)):
    require_csrf(request, auth)
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(422, "Nothing to update")
    colors = None
    if "palette" in changes and "colors" in changes:
        raise HTTPException(422, "Send either palette or colors, not both")
    if "palette" in changes:
        colors = PALETTES.get(changes["palette"])
        if colors is None:
            raise HTTPException(422, "Unknown palette")
    if "colors" in changes:
        try:
            colors = normalize_colors(changes["colors"])
        except InvalidColors as error:
            raise HTTPException(422, str(error)) from error
        changes["palette"] = CUSTOM_PALETTE
    with admin_session(auth) as (conn, tid, _role):
        current = read_branding(conn, tid)
        next_palette = changes.get("palette", current[0])
        next_colors = colors if colors is not None else (current[1] or {})
        next_tagline = changes["tagline"] if "tagline" in changes else current[5]
        next_instagram = changes["instagram_url"] if "instagram_url" in changes else current[6]
        next_category = changes["category"] if "category" in changes else current[7]
        next_listed = changes["listed_on_hub"] if "listed_on_hub" in changes else current[8]
        conn.execute(
            """INSERT INTO tenant_branding (tenant_id, palette, colors, tagline, instagram_url, category, listed_on_hub)
               VALUES (%s, %s, %s::jsonb, %s, %s, %s, %s)
               ON CONFLICT (tenant_id) DO UPDATE SET
                   palette = EXCLUDED.palette,
                   colors = EXCLUDED.colors,
                   tagline = EXCLUDED.tagline,
                   instagram_url = EXCLUDED.instagram_url,
                   category = EXCLUDED.category,
                   listed_on_hub = EXCLUDED.listed_on_hub,
                   theme_version = tenant_branding.theme_version + 1""",
            (tid, next_palette, Jsonb(next_colors), next_tagline, next_instagram, next_category, next_listed),
        )
        row = read_branding(conn, tid)
    response.headers.update(NO_STORE)
    return branding_json(row, tid)


@router.get("/branding/palette-suggestion")
def palette_suggestion(response: Response, auth=Depends(authenticated)):
    with admin_session(auth) as (conn, tid, _role):
        row = conn.execute("SELECT logo_png FROM tenant_branding WHERE tenant_id = %s", (tid,)).fetchone()
    if not row or row[0] is None:
        raise HTTPException(404, "Upload a logo first")
    response.headers.update(NO_STORE)
    return {"colors": suggest_palette(bytes(row[0]))}


@router.put("/branding/logo")
def upload_logo(request: Request, response: Response, logo: UploadFile = File(...), auth=Depends(authenticated)):
    require_csrf(request, auth)
    with admin_session(auth):
        pass
    data = logo.file.read(MAX_LOGO_UPLOAD_BYTES + 1)
    try:
        png = process_logo(data)
    except InvalidLogo as error:
        raise HTTPException(error.status, str(error)) from error
    with admin_session(auth) as (conn, tid, _role):
        conn.execute(
            """INSERT INTO tenant_branding (tenant_id, logo_png) VALUES (%s, %s)
               ON CONFLICT (tenant_id) DO UPDATE SET logo_png = EXCLUDED.logo_png, theme_version = tenant_branding.theme_version + 1""",
            (tid, png),
        )
        row = read_branding(conn, tid)
    response.headers.update(NO_STORE)
    return branding_json(row, tid)


@router.delete("/branding/logo")
def delete_logo(request: Request, response: Response, auth=Depends(authenticated)):
    require_csrf(request, auth)
    with admin_session(auth) as (conn, tid, _role):
        conn.execute(
            "UPDATE tenant_branding SET logo_png = NULL, theme_version = theme_version + 1 WHERE tenant_id = %s AND logo_png IS NOT NULL",
            (tid,),
        )
        row = read_branding(conn, tid)
    response.headers.update(NO_STORE)
    return branding_json(row, tid)


public_router = APIRouter()


@public_router.get("/tenant/logo/{token}.png")
def public_logo(token: str, request: Request, tid: UUID = Depends(tenant_id_for_host)):
    miss = HTTPException(404, "Not found", headers={"Cache-Control": "no-store"})
    if not re.fullmatch(r"[0-9a-f]{32}", token):
        raise miss
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = conn.execute(
            """SELECT b.theme_version FROM tenant_branding b JOIN tenants t ON t.id = b.tenant_id
               WHERE b.tenant_id = %s AND t.status = 'active' AND b.logo_png IS NOT NULL""",
            (tid,),
        ).fetchone()
        if not row or token != logo_token(tid, row[0]):
            raise miss
        etag = f'"{token}"'
        headers = {
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "public, max-age=31536000, immutable",
            "ETag": etag,
            "Vary": "Host",
        }
        if etag in [v.strip().removeprefix("W/") for v in request.headers.get("if-none-match", "").split(",")]:
            return Response(status_code=304, headers=headers)
        data = conn.execute("SELECT logo_png FROM tenant_branding WHERE tenant_id = %s", (tid,)).fetchone()[0]
    return Response(
        bytes(data), media_type="image/png", headers={**headers, "Content-Disposition": 'inline; filename="logo.png"'}
    )
