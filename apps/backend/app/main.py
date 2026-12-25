import asyncio
import logging
from contextlib import asynccontextmanager
from functools import partial
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from psycopg_pool import PoolTimeout

from app.api.app_session import router as app_session_router
from app.api.auth import router as auth_router
from app.api.hub import router as hub_router
from app.api.origin_gate import OriginGate
from app.api.public_events import router as public_events_router
from app.api.public_orders import router as public_orders_router
from app.api.tenant_admin import public_router as tenant_logo_router
from app.api.tenant_admin import router as tenant_admin_router
from app.api.tenant_context import router as tenant_context_router
from app.api.upload_limit import LogoUploadLimit
from app.core.config import settings
from app.db.pool import close_pools, open_pool
from app.db.runtime_role import assert_safe_runtime_role
from app.services.image_cache_service import image_cache_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await asyncio.to_thread(assert_safe_runtime_role, settings.DATABASE_URL)
    try:
        await asyncio.to_thread(open_pool, settings.DATABASE_URL)
        yield
    finally:
        try:
            await image_cache_service.close()
        finally:
            await asyncio.to_thread(close_pools)


app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan,
)


@app.exception_handler(PoolTimeout)
async def database_pool_exhausted(_request: Request, error: PoolTimeout) -> JSONResponse:
    logger.warning("database pool exhausted: %s", error)
    return JSONResponse({"detail": "Service temporarily unavailable"}, status_code=503, headers={"Retry-After": "1"})


app.add_middleware(LogoUploadLimit)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_middleware(OriginGate)

app.include_router(auth_router, prefix=f"{settings.API_V1_STR}/auth")
app.include_router(hub_router, prefix=settings.API_V1_STR)
app.include_router(public_events_router, prefix=settings.API_V1_STR)
app.include_router(public_orders_router, prefix=settings.API_V1_STR)
app.include_router(tenant_context_router, prefix=settings.API_V1_STR)
app.include_router(app_session_router, prefix=settings.API_V1_STR)
app.include_router(tenant_admin_router, prefix=settings.API_V1_STR)
app.include_router(tenant_logo_router, prefix=settings.API_V1_STR)

if settings.FRONTEND_DIST:
    frontend_dist = Path(settings.FRONTEND_DIST)
    frontend_index = frontend_dist / "index.html"
    if not frontend_index.is_file():
        raise RuntimeError("FRONTEND_DIST must contain a built index.html")

    def frontend_page() -> FileResponse:
        return FileResponse(frontend_index, headers={"Cache-Control": "no-cache"})

    for path in (
        "/",
        "/app",
        "/cadastro",
        "/eventos/{event_slug}",
        "/painel",
        "/manage",
        "/admin",
        "/auth/callback",
    ):
        app.add_api_route(path, frontend_page, methods=["GET", "HEAD"], include_in_schema=False)

    def frontend_file(file: Path) -> FileResponse:
        return FileResponse(file)

    for entry in frontend_dist.iterdir():
        if entry.is_dir():
            app.mount(f"/{entry.name}", StaticFiles(directory=entry), name=entry.name)
        elif entry.is_file():
            app.add_api_route(
                f"/{entry.name}", partial(frontend_file, entry), methods=["GET", "HEAD"], include_in_schema=False
            )
