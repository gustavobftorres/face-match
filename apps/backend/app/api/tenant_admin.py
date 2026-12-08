import re
import unicodedata
from contextlib import contextmanager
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
EVENT_COLUMNS = "id, name, slug, status, description, drive_folder_id, photo_count, faces_count, index_status, indexed_at, created_at, updated_at"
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
)
EVENT_WITH_RUN = f"{EVENT_COLUMNS}, {RUN_SUMMARY}"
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
    data = dict(zip((*EVENT_KEYS, "drive_index_run"), row, strict=True))
    data["id"] = str(data["id"])
    data["indexed_at"] = data["indexed_at"].isoformat() if data["indexed_at"] else None
    data["created_at"], data["updated_at"] = data["created_at"].isoformat(), data["updated_at"].isoformat()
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


class EventCreate(EventFields):
    name: str = Field(min_length=1, max_length=120)
    slug: str = Field(min_length=1, max_length=63, pattern=SLUG)
    description: str | None = Field(default=None, max_length=2000)


class EventUpdate(EventFields):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    slug: str | None = Field(default=None, min_length=1, max_length=63, pattern=SLUG)
    description: str | None = Field(default=None, max_length=2000)


class EventDriveIndexRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    drive_link: str = Field(min_length=5, max_length=500)
    access_token: str | None = Field(default=None, max_length=4096)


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
    try:
        with admin_session(auth) as (conn, tid, _role):
            row = conn.execute(
                f"INSERT INTO events (id, tenant_id, name, slug, description) VALUES (%s, %s, %s, %s, %s) RETURNING {EVENT_WITH_RUN}",
                (uuid4(), tid, body.name, body.slug, body.description),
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
    ):
        raise HTTPException(422, "Nothing to update")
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
    palette, colors, has_logo, version, theme_key, tagline, instagram_url = row
    return {
        "palette": palette,
        "colors": colors or {},
        "logo_url": logo_url(tid, version) if has_logo else None,
        "theme_version": version,
        "theme_key": theme_key or "custom",
        "tagline": tagline,
        "instagram_url": instagram_url,
        "palettes": {key: value for key, value in PALETTES.items()},
    }


def read_branding(conn, tid):
    row = conn.execute(
        "SELECT palette, colors, logo_png IS NOT NULL, theme_version, theme_key, tagline, instagram_url FROM tenant_branding WHERE tenant_id = %s",
        (tid,),
    ).fetchone()
    return row or (None, {}, False, 1, "custom", None, None)


class BrandingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    palette: str | None = Field(default=None, min_length=1, max_length=32)
    colors: dict[str, str] | None = None
    tagline: str | None = Field(default=None, max_length=240)
    instagram_url: str | None = Field(default=None, max_length=255)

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
        conn.execute(
            """INSERT INTO tenant_branding (tenant_id, palette, colors, tagline, instagram_url)
               VALUES (%s, %s, %s::jsonb, %s, %s)
               ON CONFLICT (tenant_id) DO UPDATE SET
                   palette = EXCLUDED.palette,
                   colors = EXCLUDED.colors,
                   tagline = EXCLUDED.tagline,
                   instagram_url = EXCLUDED.instagram_url,
                   theme_version = tenant_branding.theme_version + 1""",
            (tid, next_palette, Jsonb(next_colors), next_tagline, next_instagram),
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
