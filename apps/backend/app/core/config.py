from pathlib import Path

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = (
    BACKEND_ROOT.parent.parent
    if BACKEND_ROOT.name == "backend" and BACKEND_ROOT.parent.name == "apps"
    else BACKEND_ROOT
)


class Settings(BaseSettings):
    API_V1_STR: str = "/api/v1"
    FRONTEND_DIST: str = ""
    PROJECT_NAME: str = "Face Match"
    REDIS_URL: str = "redis://localhost:6379/0"
    ALLOWED_ORIGINS: list[str] = ["*"]
    GOOGLE_CLIENT_ID: str = ""
    GOOGLE_CLIENT_SECRET: str = ""
    GOOGLE_REDIRECT_URI: str = "http://localhost:3000/auth/callback"
    DATABASE_URL: str = ""
    DATABASE_URL_UNPOOLED: str = ""
    DATABASE_ADMIN_URL: str = ""
    DB_POOL_MIN_SIZE: int = 1
    DB_POOL_MAX_SIZE: int = 10
    DB_POOL_TIMEOUT: float = 10.0
    DB_POOL_MAX_IDLE: float = 300.0
    DB_POOL_MAX_LIFETIME: float = 1800.0
    EVENT_COUNTER_LOCK_TIMEOUT_MS: int = 200
    APP_BASE_DOMAIN: str = "localhost"
    HUB_HOSTS: list[str] = ["localhost", "127.0.0.1"]
    SESSION_COOKIE_SECURE: bool = True
    ORIGIN_VERIFY_SECRETS: list[str] = []
    THUMBNAIL_CACHE_DIR: str = str(BACKEND_ROOT / ".cache" / "thumbnails")
    LOCAL_STORAGE_DIR: str = str(BACKEND_ROOT / ".cache" / "media")
    STORAGE_BACKEND: str = "local"
    PAYMENT_GATEWAY_MODE: str = "mock"
    PLATFORM_FEE_RATE: float = Field(default=0.10, ge=0.0, le=0.5)
    PUBLIC_SEARCH_MAX_DISTANCE: float = Field(default=0.6, gt=0, le=0.6)
    PUBLIC_SEARCH_PRIMARY_DISTANCE: float = Field(default=0.5567551387797269, gt=0, le=0.5567551387797269)
    PREWARM_THUMBNAILS_ON_SEARCH: bool = True
    DRIVE_EMBEDDED_FOLDER_URL: str = "https://drive.google.com/embeddedfolderview?id={folder_id}"
    DRIVE_PUBLIC_FILE_VIEW_URL: str = "https://drive.google.com/file/d/{file_id}/view"
    DRIVE_PUBLIC_DOWNLOAD_URL: str = "https://drive.usercontent.google.com/download?id={file_id}&export=download"
    DRIVE_PUBLIC_UC_DOWNLOAD_URL: str = "https://drive.google.com/uc?id={file_id}&export=download"
    DRIVE_PUBLIC_THUMBNAIL_URL: str = "https://drive.google.com/thumbnail?id={file_id}&sz=w800"
    DRIVE_FAST_THUMBNAIL_URL: str = "https://lh3.googleusercontent.com/d/{file_id}=w{width}"
    DRIVE_THUMBNAIL_SIZE_URL: str = "https://drive.google.com/thumbnail?id={file_id}&sz=w{width}"
    DRIVE_API_FILE_MEDIA_URL: str = "https://www.googleapis.com/drive/v3/files/{file_id}?alt=media"

    model_config = SettingsConfigDict(
        env_file=(
            str(REPO_ROOT / ".env"),
            str(REPO_ROOT / ".env.local"),
            str(BACKEND_ROOT / ".env"),
            str(BACKEND_ROOT / ".env.local"),
            ".env",
            ".env.local",
        ),
        case_sensitive=True,
        extra="ignore",
    )

    @field_validator("ORIGIN_VERIFY_SECRETS")
    @classmethod
    def origin_secrets_are_strong(cls, secrets: list[str]) -> list[str]:
        if any(len(secret) < 32 or not secret.isascii() for secret in secrets):
            raise ValueError("each ORIGIN_VERIFY_SECRETS entry must be at least 32 ASCII characters")
        return secrets

    def is_hub_host(self, hostname: str) -> bool:
        normalized = hostname.strip().lower().split(":", 1)[0]
        return normalized in {entry.strip().lower() for entry in self.HUB_HOSTS}


settings = Settings()
for _env_attr in (
    "REDIS_URL",
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
    "DATABASE_ADMIN_URL",
    "APP_BASE_DOMAIN",
):
    _env_val = getattr(settings, _env_attr, "")
    if isinstance(_env_val, str):
        setattr(settings, _env_attr, _env_val.strip("'\" \n"))
