import base64
import os
import re
import time
from typing import Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import FileResponse, StreamingResponse
from starlette.background import BackgroundTask
from starlette.concurrency import run_in_threadpool

from app.api.tenant_context import tenant_id_for_host
from app.core.config import settings
from app.db.session import tenant_session
from app.schemas.requests import PublicSearchRequest
from app.services.event_face_store import event_face_store
from app.services.event_recognition import InvalidSelfie, encode_selfie
from app.services.image_cache_service import IMAGE_CACHE_HEADERS, image_cache_service

router = APIRouter()
PUBLIC_EVENT_COLUMNS = "id, name, slug, description, photo_count, faces_count, index_status, indexed_at, created_at"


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
    }


def _build_event_image_headers(file_name: str, download: bool = False) -> dict[str, str]:
    headers = dict(IMAGE_CACHE_HEADERS)
    if download:
        safe_name = os.path.basename(file_name).replace('"', "").replace("\r", "").replace("\n", "")
        headers["Content-Disposition"] = f'attachment; filename="{safe_name}"'
    return headers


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
    try:
        raw_target = request.target_face.split(",", 1)[1] if "," in request.target_face else request.target_face
        image_data = base64.b64decode(raw_target)
    except Exception:
        raise HTTPException(400, "Invalid Base64 target face string") from None

    try:
        target_encoding = await run_in_threadpool(encode_selfie, image_data)
    except InvalidSelfie:
        raise HTTPException(400, "Envie uma selfie nítida com apenas um rosto bem visível.") from None

    search = await run_in_threadpool(
        event_face_store.search_event_faces,
        tid,
        event_id,
        target_encoding,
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
        "elapsed_ms": elapsed_ms,
    }


@router.get("/public/events/{event_id}/images/{file_id}")
async def get_public_event_image(
    event_id: UUID,
    file_id: str,
    size: Literal["full", "thumb", "preview"] = Query("full"),
    download: bool = Query(False),
    tid: UUID = Depends(tenant_id_for_host),
):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", file_id):
        raise HTTPException(400, "Invalid file ID")

    meta = await run_in_threadpool(event_face_store.get_event_file_meta, tid, event_id, file_id)
    if not meta:
        raise HTTPException(404, "Photo not found")

    effective_token = meta.get("access_token")
    response_headers = _build_event_image_headers(meta.get("file_name") or f"{file_id}.jpg", download=download)

    if size in ("thumb", "preview"):
        cached_path = await image_cache_service.get_or_fetch_variant(
            file_id=file_id,
            variant=size,
            access_token=effective_token,
        )
        if cached_path is not None:
            return FileResponse(cached_path, media_type="image/jpeg", headers=response_headers)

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
