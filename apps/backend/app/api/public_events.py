import base64
import logging
import os
import re
import time
from typing import Literal
from uuid import UUID, uuid4

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from fastapi.responses import FileResponse, StreamingResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from app.api.tenant_context import tenant_id_for_host
from app.core.config import settings
from app.db.session import tenant_session
from app.schemas.requests import PhotoRemovalRequestBody, PublicSearchRequest
from app.services.event_face_store import event_face_store
from app.services.event_recognition import InvalidSelfie, encode_selfie
from app.services.image_cache_service import IMAGE_CACHE_HEADERS, IMAGE_VARIANT_WIDTHS, image_cache_service
from app.services.storage_service import build_storage_key, render_jpeg_variant, storage_service

logger = logging.getLogger(__name__)
router = APIRouter()
PUBLIC_EVENT_PREVIEW_SQL = """COALESCE(
    (
        SELECT array_agg(sub.file_id ORDER BY sub.ord)
        FROM (
            SELECT file_id, md5(file_id) AS ord
            FROM (
                SELECT file_id FROM event_photos WHERE tenant_id = events.tenant_id AND event_id = events.id
                UNION
                SELECT file_id FROM event_faces WHERE tenant_id = events.tenant_id AND event_id = events.id
            ) all_files
            ORDER BY ord
            LIMIT 12
        ) sub
    ),
    ARRAY[]::text[]
)"""
PUBLIC_EVENT_COLUMNS = (
    "id, name, slug, description, photo_count, faces_count, index_status, indexed_at, created_at, "
    "delivery_mode, watermark_enabled, price_per_photo_cents, bundle_pricing, retention_days, expires_at, "
    f"{PUBLIC_EVENT_PREVIEW_SQL}"
)


def _serialize_public_event(row) -> dict:
    return {
        "id": str(row[0]),
        "name": row[1],
        "slug": row[2],
        "description": row[3],
        "photo_count": row[4],
        "faces_count": row[5],
        "index_status": row[6],
        "indexed_at": row[7].isoformat() if row[7] else None,
        "created_at": row[8].isoformat() if row[8] else None,
        "delivery_mode": row[9],
        "watermark_enabled": bool(row[10]),
        "price_per_photo_cents": int(row[11] or 0),
        "bundle_pricing": row[12] or [],
        "retention_days": int(row[13] or 90),
        "expires_at": row[14].isoformat() if row[14] else None,
        "preview_file_ids": list(row[15] or []) if len(row) > 15 else [],
    }


def _build_event_image_headers(file_name: str, download: bool = False, *, private: bool = False) -> dict[str, str]:
    headers = {"Cache-Control": "private, no-store"} if private else dict(IMAGE_CACHE_HEADERS)
    if download:
        safe_name = os.path.basename(file_name).replace('"', "").replace("\r", "").replace("\n", "")
        headers["Content-Disposition"] = f'attachment; filename="{safe_name}"'
    return headers


def _safe_record_download(tid: UUID, event_id: UUID) -> None:
    if not settings.DATABASE_URL:
        return
    try:
        event_face_store.record_event_download(tid, event_id)
    except Exception:
        logger.debug("Skipped download analytics update for event %s", event_id)


def _decode_selfies(raw_faces: list[str]) -> list[bytes]:
    decoded: list[bytes] = []
    for raw_face in raw_faces:
        try:
            payload = raw_face.split(",", 1)[1] if "," in raw_face else raw_face
            decoded.append(base64.b64decode(payload))
        except Exception:
            raise HTTPException(400, "Invalid Base64 target face string") from None
    return decoded


@router.get("/public/events")
def list_public_events(tid: UUID = Depends(tenant_id_for_host)):
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        rows = conn.execute(
            f"""SELECT {PUBLIC_EVENT_COLUMNS}
                FROM events
                WHERE status = 'published'
                ORDER BY indexed_at DESC NULLS LAST, created_at DESC""",
        ).fetchall()
    return {"events": [_serialize_public_event(row) for row in rows]}


@router.get("/public/events/{slug_or_id}")
def get_public_event(slug_or_id: str, tid: UUID = Depends(tenant_id_for_host)):
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = None
        try:
            parsed_id = UUID(slug_or_id)
            row = conn.execute(
                f"SELECT {PUBLIC_EVENT_COLUMNS} FROM events WHERE id = %s AND status = 'published'",
                (parsed_id,),
            ).fetchone()
        except ValueError:
            pass
        if row is None:
            row = conn.execute(
                f"SELECT {PUBLIC_EVENT_COLUMNS} FROM events WHERE slug = %s AND status = 'published'",
                (slug_or_id,),
            ).fetchone()
    if row is None:
        raise HTTPException(404, "Event not found")
    return _serialize_public_event(row)


@router.post("/public/events/{event_id}/search")
async def search_public_event_faces(
    event_id: UUID,
    request: PublicSearchRequest,
    background_tasks: BackgroundTasks,
    tid: UUID = Depends(tenant_id_for_host),
):
    if not await run_in_threadpool(event_face_store.is_published_event, tid, event_id):
        raise HTTPException(404, "Event not found")

    start_time = time.perf_counter()
    selfie_payloads = _decode_selfies(request.resolved_faces())
    encodings = []
    for index, image_data in enumerate(selfie_payloads, start=1):
        try:
            encodings.append(await run_in_threadpool(encode_selfie, image_data))
        except InvalidSelfie:
            if len(selfie_payloads) == 1:
                raise HTTPException(400, "Envie uma selfie nítida com apenas um rosto bem visível.") from None
            raise HTTPException(
                400, f"A selfie #{index} não pôde ser lida com clareza. Use apenas um rosto bem visível."
            ) from None

    query_encodings = encodings[0] if len(encodings) == 1 else encodings
    search = await run_in_threadpool(
        event_face_store.search_event_faces,
        tid,
        event_id,
        query_encodings,
        request.tolerance,
    )
    if search is None:
        raise HTTPException(404, "Event not found")
    total_photos, event_access_token, matches = search
    elapsed_ms = int((time.perf_counter() - start_time) * 1000)

    primary = [match for match in matches if not match["needs_review"]]
    if settings.PREWARM_THUMBNAILS_ON_SEARCH and primary:
        background_tasks.add_task(
            image_cache_service.enqueue_prewarm,
            [m["file_id"] for m in primary[:24]],
            event_access_token,
        )

    return {
        "event_id": str(event_id),
        "folder_id": str(event_id),
        "total_photos": total_photos,
        "matches": matches,
        "selfies_used": len(encodings),
        "elapsed_ms": elapsed_ms,
    }


@router.post("/public/events/{event_id}/removal-requests", status_code=201)
def create_photo_removal_request(
    event_id: UUID,
    body: PhotoRemovalRequestBody,
    tid: UUID = Depends(tenant_id_for_host),
):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", body.file_id):
        raise HTTPException(400, "Invalid file ID")
    meta = event_face_store.get_event_file_meta(tid, event_id, body.file_id)
    if not meta:
        raise HTTPException(404, "Photo not found")
    request_id = uuid4()
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        conn.execute(
            """INSERT INTO photo_removal_requests (id, tenant_id, event_id, file_id, requester_contact, reason)
               VALUES (%s, %s, %s, %s, %s, %s)""",
            (
                request_id,
                tid,
                event_id,
                body.file_id,
                body.requester_contact.strip(),
                (body.reason or "").strip() or None,
            ),
        )
    return {"id": str(request_id), "status": "pending"}


async def _serve_watermarked_variant(
    tid: UUID,
    event_id: UUID,
    file_id: str,
    variant: Literal["thumb", "preview"],
    meta: dict,
    response_headers: dict[str, str],
) -> Response | None:
    key_field = f"storage_key_watermarked_{variant}"
    existing_key = meta.get(key_field) or build_storage_key(tid, event_id, file_id, f"wm_{variant}")
    cached_bytes = await run_in_threadpool(storage_service.get_bytes, existing_key)
    if cached_bytes:
        return Response(content=cached_bytes, media_type="image/jpeg", headers=response_headers)

    source_bytes: bytes | None = None
    if meta.get("storage_key_original"):
        source_bytes = await run_in_threadpool(storage_service.get_bytes, meta["storage_key_original"])
    if source_bytes is None:
        cached_path = await image_cache_service.get_or_fetch_variant(
            file_id=file_id,
            variant=variant,
            access_token=meta.get("access_token"),
        )
        if cached_path is not None:
            source_bytes = await run_in_threadpool(cached_path.read_bytes)
    if source_bytes is None:
        return None
    label = meta.get("tenant_name") or "FACE MATCH"
    watermarked = await run_in_threadpool(
        render_jpeg_variant,
        source_bytes,
        IMAGE_VARIANT_WIDTHS[variant],
        82,
        label,
    )
    await run_in_threadpool(storage_service.put_bytes, existing_key, watermarked, "image/jpeg")
    return Response(content=watermarked, media_type="image/jpeg", headers=response_headers)


@router.get("/public/events/{event_id}/images/{file_id}")
async def get_public_event_image(
    event_id: UUID,
    file_id: str,
    background_tasks: BackgroundTasks,
    size: Literal["full", "thumb", "preview"] = Query("full"),
    download: bool = Query(False),
    grant: str | None = Query(None),
    tid: UUID = Depends(tenant_id_for_host),
):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", file_id):
        raise HTTPException(400, "Invalid file ID")

    meta = await run_in_threadpool(event_face_store.get_event_file_meta, tid, event_id, file_id)
    if not meta:
        raise HTTPException(404, "Photo not found")

    delivery_mode = meta.get("delivery_mode") or "free"
    is_paid = delivery_mode == "paid"
    needs_watermark = is_paid or bool(meta.get("watermark_enabled"))
    effective_token = meta.get("access_token")
    file_name = meta.get("file_name") or f"{file_id}.jpg"

    if size == "full" and is_paid:
        authorized = await run_in_threadpool(event_face_store.has_valid_download_grant, tid, event_id, file_id, grant)
        if not authorized:
            raise HTTPException(402, "Compre esta foto para liberar o download em alta resolução.")

    response_headers = _build_event_image_headers(file_name, download=download, private=is_paid and size == "full")
    if download:
        background_tasks.add_task(_safe_record_download, tid, event_id)

    if size in ("thumb", "preview"):
        if needs_watermark:
            watermarked_response = await _serve_watermarked_variant(
                tid, event_id, file_id, size, meta, response_headers
            )
            if watermarked_response is not None:
                return watermarked_response
            raise HTTPException(502, "Failed to render protected preview")

        stored_key = meta.get(f"storage_key_{size}")
        if stored_key:
            stored_bytes = await run_in_threadpool(storage_service.get_bytes, stored_key)
            if stored_bytes:
                return Response(content=stored_bytes, media_type="image/jpeg", headers=response_headers)

        cached_path = await image_cache_service.get_or_fetch_variant(
            file_id=file_id,
            variant=size,
            access_token=effective_token,
        )
        if cached_path is not None:
            return FileResponse(cached_path, media_type="image/jpeg", headers=response_headers)

    if meta.get("storage_key_original"):
        original_bytes = await run_in_threadpool(storage_service.get_bytes, meta["storage_key_original"])
        if original_bytes:
            return Response(content=original_bytes, media_type="image/jpeg", headers=response_headers)

    client = httpx.AsyncClient(follow_redirects=True, timeout=30.0)
    response = None
    try:
        if effective_token:
            api_url = settings.DRIVE_API_FILE_MEDIA_URL.format(file_id=file_id)
            req = client.build_request("GET", api_url, headers={"Authorization": f"Bearer {effective_token}"})
            response = await client.send(req, stream=True)
            if response.status_code != 200:
                await response.aclose()
                response = None

        if response is None:
            public_url = settings.DRIVE_PUBLIC_DOWNLOAD_URL.format(file_id=file_id)
            req = client.build_request("GET", public_url)
            response = await client.send(req, stream=True)

        content_type = response.headers.get("content-type", "image/jpeg").lower()
        if response.status_code != 200 or content_type.startswith("text/html"):
            status = 401 if content_type.startswith("text/html") else response.status_code
            await response.aclose()
            await client.aclose()
            raise HTTPException(status, "Failed to fetch image from Drive")

        async def stream_chunks():
            async for chunk in response.aiter_bytes():
                yield chunk

        async def close_stream():
            await response.aclose()
            await client.aclose()

        return StreamingResponse(
            stream_chunks(),
            media_type=content_type.split(";", 1)[0],
            headers=response_headers,
            background=BackgroundTask(close_stream),
        )
    except HTTPException:
        raise
    except Exception as exc:
        if response is not None:
            await response.aclose()
        await client.aclose()
        raise HTTPException(502, f"Failed to fetch image from Drive: {exc}") from exc
