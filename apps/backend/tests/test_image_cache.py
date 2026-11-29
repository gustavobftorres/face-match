from io import BytesIO
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.api import public_events
from app.api.tenant_context import tenant_id_for_host
from app.main import app
from app.services.image_cache_service import ImageCacheService


def _make_jpeg_bytes(width: int = 1200, height: int = 800) -> bytes:
    image = Image.new("RGB", (width, height), color=(230, 81, 26))
    buf = BytesIO()
    image.save(buf, format="JPEG")
    return buf.getvalue()


def _fake_streaming_client(payload: bytes):
    async def fake_iter_bytes():
        yield payload

    async def fake_aclose():
        return None

    fake_response = MagicMock()
    fake_response.status_code = 200
    fake_response.headers = {"content-type": "image/jpeg"}
    fake_response.aiter_bytes = fake_iter_bytes
    fake_response.aclose = fake_aclose

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        def build_request(self, method, url, headers=None):
            return (method, url, headers)

        async def send(self, req, stream=True):
            return fake_response

        async def aclose(self):
            return None

    return FakeAsyncClient


@pytest.fixture
def published_file(tmp_path, monkeypatch):
    tid, eid = uuid4(), uuid4()
    cache = ImageCacheService(cache_dir=str(tmp_path / "cache"))
    monkeypatch.setattr(public_events, "image_cache_service", cache)
    monkeypatch.setattr(
        public_events.event_face_store,
        "get_event_file_meta",
        lambda _tid, _eid, file_id: {"file_name": "273A7563.jpg", "access_token": None},
    )
    app.dependency_overrides[tenant_id_for_host] = lambda: tid
    yield eid, cache
    app.dependency_overrides.clear()


def test_cache_thumbnail_from_bytes_resizes_and_persists(tmp_path):
    cache = ImageCacheService(cache_dir=str(tmp_path / "thumbs"))
    raw = _make_jpeg_bytes(width=1600, height=1200)

    saved = cache.cache_thumbnail_from_bytes("FILE_123", raw, variant="thumb")

    assert saved is not None
    assert saved.is_file()
    with Image.open(saved) as thumb:
        assert max(thumb.size) == 480


def test_public_event_image_thumb_caches_and_hits_disk_on_repeat_request(published_file, monkeypatch):
    eid, cache = published_file
    thumb_bytes = _make_jpeg_bytes(width=480, height=320)
    mock_response = MagicMock()
    mock_response.status_code = 200
    mock_response.headers = {"content-type": "image/jpeg"}
    mock_response.content = thumb_bytes

    mock_client = MagicMock()
    mock_client.is_closed = False
    mock_client.get = AsyncMock(return_value=mock_response)
    monkeypatch.setattr(cache, "get_http_client", lambda: mock_client)

    client = TestClient(app)
    path = f"/api/v1/public/events/{eid}/images/THUMB_FILE_1?size=thumb"
    first = client.get(path, headers={"Host": "siqui.localhost:3000"})
    second = client.get(path, headers={"Host": "siqui.localhost:3000"})

    assert first.status_code == 200
    assert second.status_code == 200
    assert first.content == thumb_bytes
    assert second.content == thumb_bytes
    assert "max-age=604800" in first.headers["cache-control"]
    assert mock_client.get.await_count == 1


def test_public_event_image_streams_public_file_without_token(published_file, monkeypatch):
    eid, _cache = published_file
    jpeg_bytes = _make_jpeg_bytes(width=32, height=32)
    monkeypatch.setattr(public_events.httpx, "AsyncClient", _fake_streaming_client(jpeg_bytes))

    client = TestClient(app)
    response = client.get(
        f"/api/v1/public/events/{eid}/images/FILE_PUBLIC_1",
        headers={"Host": "siqui.localhost:3000"},
    )

    assert response.status_code == 200
    assert response.content == jpeg_bytes
    assert response.headers["content-type"].startswith("image/jpeg")


def test_public_event_image_download_param_sets_content_disposition(published_file, monkeypatch):
    eid, _cache = published_file
    monkeypatch.setattr(public_events.httpx, "AsyncClient", _fake_streaming_client(_make_jpeg_bytes(800, 600)))

    client = TestClient(app)
    resp = client.get(
        f"/api/v1/public/events/{eid}/images/FULL_FILE_1?size=full&download=true",
        headers={"Host": "siqui.localhost:3000"},
    )

    assert resp.status_code == 200
    assert resp.headers["content-disposition"] == 'attachment; filename="273A7563.jpg"'
    assert "max-age=604800" in resp.headers["cache-control"]
