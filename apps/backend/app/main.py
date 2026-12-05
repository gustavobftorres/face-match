import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg_pool import PoolTimeout

from app.api.app_session import router as app_session_router
from app.api.auth import router as auth_router
from app.api.hub import router as hub_router
from app.api.public_events import router as public_events_router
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

app.include_router(auth_router, prefix=f"{settings.API_V1_STR}/auth")
app.include_router(hub_router, prefix=settings.API_V1_STR)
app.include_router(public_events_router, prefix=settings.API_V1_STR)
app.include_router(tenant_context_router, prefix=settings.API_V1_STR)
app.include_router(app_session_router, prefix=settings.API_V1_STR)
app.include_router(tenant_admin_router, prefix=settings.API_V1_STR)
app.include_router(tenant_logo_router, prefix=settings.API_V1_STR)
