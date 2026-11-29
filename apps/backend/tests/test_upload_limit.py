from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.upload_limit import LogoUploadLimit
from app.core.config import settings


def test_logo_upload_limit_uses_configured_prefix_and_optional_slash(monkeypatch):
    monkeypatch.setattr(settings, "API_V1_STR", "/custom/v2")
    app = FastAPI()
    app.add_middleware(LogoUploadLimit)

    @app.put("/custom/v2/admin/branding/logo")
    async def endpoint(request: Request):
        return {"size": len(await request.body())}

    client = TestClient(app)
    base = "/custom/v2/admin/branding/logo"
    assert client.put(base, content=b"valid").json()["size"] == 5
    large = b"x" * (1024 * 1024 + 65537)
    assert client.put(base, content=large).status_code == 413
    assert client.put(base + "/", content=large).status_code == 413


def test_logo_upload_limit_ignores_other_routes(monkeypatch):
    monkeypatch.setattr(settings, "API_V1_STR", "/api/v1")
    app = FastAPI()
    app.add_middleware(LogoUploadLimit)

    @app.post("/api/v1/public/events/x/search")
    async def endpoint(request: Request):
        return {"size": len(await request.body())}

    large = b"x" * (1024 * 1024 + 65537)
    assert TestClient(app).post("/api/v1/public/events/x/search", content=large).json()["size"] == len(large)
