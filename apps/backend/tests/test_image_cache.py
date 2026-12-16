import asyncio
from io import BytesIO
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.api import public_events
from app.api.tenant_context import tenant_id_for_host
from app.main import app
from app.services import image_cache_service
from app.services.image_cache_service import PREWARM_CONCURRENCY, PREWARM_QUEUE_LIMIT, ImageCacheService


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
    monkeypatch.setattr(cache, "get_http_client", lambda **_: mock_client)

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


def test_prewarm_is_bounded_and_visible_files_bypass_the_queue(tmp_path, monkeypatch):
    cache = ImageCacheService(str(tmp_path))

    async def exercise():
        started = []
        warming_cap_reached = asyncio.Event()
        visible_started = asyncio.Event()
        release_warming = asyncio.Event()
        release_visible = asyncio.Event()

        async def fetch(file_id, _variant, _token, *, speculative):
            started.append((file_id, speculative))
            if speculative:
                if len(started) == PREWARM_CONCURRENCY:
                    warming_cap_reached.set()
                await release_warming.wait()
            else:
                visible_started.set()
                await release_visible.wait()
            return b"jpeg"

        monkeypatch.setattr(cache, "_fetch_variant_bytes", fetch)
        try:
            await asyncio.gather(
                *(cache.enqueue_prewarm([f"{search}-{i}" for i in range(24)], None) for search in range(12))
            )
            await asyncio.wait_for(warming_cap_reached.wait(), 1)
            assert len(cache._pending) == PREWARM_QUEUE_LIMIT
            assert len(started) == PREWARM_CONCURRENCY

            visible_id = "0-10"
            assert (visible_id, "thumb") in cache._pending
            visible = asyncio.create_task(cache.get_or_fetch_variant(visible_id, "thumb"))
            await asyncio.wait_for(visible_started.wait(), 1)
            assert started[-1] == (visible_id, False)
            await cache.enqueue_prewarm([visible_id, "0-0"], None)
            release_warming.set()
            await asyncio.gather(*(task for key, task in cache._inflight.items() if key[0] != visible_id))
            assert len(started) == PREWARM_CONCURRENCY + 1
            release_visible.set()
            assert await visible == cache.get_cache_path(visible_id, "thumb")
        finally:
            await cache.close()

    asyncio.run(exercise())


def test_visible_and_background_requests_share_an_active_thumbnail(tmp_path, monkeypatch):
    cache = ImageCacheService(str(tmp_path))

    async def exercise():
        begun = asyncio.Event()
        release = asyncio.Event()
        fetches = []

        async def fetch(file_id, variant, token, *, speculative):
            fetches.append((file_id, variant, token, speculative))
            begun.set()
            await release.wait()
            return b"jpeg"

        monkeypatch.setattr(cache, "_fetch_variant_bytes", fetch)
        try:
            await cache.enqueue_prewarm(["same", "same"], "drive-token")
            await asyncio.wait_for(begun.wait(), 1)
            await cache.enqueue_prewarm(["same"], "drive-token")
            first = asyncio.create_task(cache.get_or_fetch_variant("same", "thumb"))
            second = asyncio.create_task(cache.get_or_fetch_variant("same", "thumb"))
            await asyncio.sleep(0)
            first.cancel()
            await asyncio.gather(first, return_exceptions=True)
            release.set()
            assert await second == cache.get_cache_path("same", "thumb")
            assert fetches == [("same", "thumb", "drive-token", True)]
        finally:
            await cache.close()

    asyncio.run(exercise())


@pytest.mark.parametrize("failure", ["unavailable", "timeout"])
def test_visible_thumbnail_recovers_from_failed_prewarm(tmp_path, monkeypatch, failure):
    cache = ImageCacheService(str(tmp_path))
    thumb_bytes = _make_jpeg_bytes(width=480, height=320)

    async def exercise():
        begun = asyncio.Event()
        release = asyncio.Event()
        active = 0
        peak = 0
        foreground_auth = []

        async def unavailable(_request):
            nonlocal active, peak
            active += 1
            peak = max(peak, active)
            begun.set()
            try:
                await release.wait()
                return httpx.Response(503)
            finally:
                active -= 1

        async def available(request):
            nonlocal peak
            peak = max(peak, active + 1)
            foreground_auth.append(request.headers.get("Authorization"))
            return httpx.Response(200, headers={"content-type": "image/jpeg"}, content=thumb_bytes)

        if failure == "timeout":
            monkeypatch.setattr(image_cache_service, "PREWARM_TIMEOUT_SECONDS", 0.03)
        async with (
            httpx.AsyncClient(transport=httpx.MockTransport(unavailable)) as speculative_client,
            httpx.AsyncClient(transport=httpx.MockTransport(available)) as visible_client,
        ):
            monkeypatch.setattr(
                cache, "get_http_client", lambda *, speculative: speculative_client if speculative else visible_client
            )
            try:
                await cache.enqueue_prewarm(["photo"], "stale-token")
                await asyncio.wait_for(begun.wait(), 1)
                request = asyncio.create_task(cache.get_or_fetch_variant("photo", "thumb", "current-token"))
                await asyncio.sleep(0)
                if failure == "unavailable":
                    release.set()
                thumbnail = await asyncio.wait_for(request, 1)
                assert thumbnail is not None and thumbnail.read_bytes()
                assert foreground_auth == ["Bearer current-token"]
                assert peak == 1
            finally:
                await cache.close()

    asyncio.run(exercise())


@pytest.mark.parametrize(("prewarm_enabled", "primary_count"), [(True, 25), (True, 2), (True, 0), (False, 25)])
def test_search_only_enqueues_thumbnails_when_prewarm_is_enabled(
    published_file, monkeypatch, prewarm_enabled, primary_count
):
    eid, cache = published_file
    matches = [{"file_id": f"photo-{i}", "needs_review": i >= primary_count} for i in range(30)]
    enqueue = AsyncMock()
    monkeypatch.setattr(cache, "enqueue_prewarm", enqueue)
    monkeypatch.setattr(public_events.settings, "PREWARM_THUMBNAILS_ON_SEARCH", prewarm_enabled)
    monkeypatch.setattr(public_events.event_face_store, "is_published_event", lambda *_: True)
    monkeypatch.setattr(public_events.event_face_store, "search_event_faces", lambda *_: (30, "drive-token", matches))
    monkeypatch.setattr(public_events, "encode_selfie", lambda _: [0])

    response = TestClient(app).post(f"/api/v1/public/events/{eid}/search", json={"target_face": "eA=="})

    assert response.status_code == 200
    assert response.json()["matches"] == matches
    if prewarm_enabled and primary_count:
        enqueue.assert_awaited_once_with(
            [match["file_id"] for match in matches[: min(24, primary_count)]], "drive-token"
        )
    else:
        enqueue.assert_not_awaited()


def test_cache_shutdown_cancels_active_fetches_and_closes_both_pools(tmp_path, monkeypatch):
    cache = ImageCacheService(str(tmp_path))

    async def exercise():
        begun = asyncio.Event()
        cancelled = asyncio.Event()

        async def fetch(*_, **_kwargs):
            begun.set()
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.set()

        monkeypatch.setattr(cache, "_fetch_variant_bytes", fetch)
        visible_client = cache.get_http_client()
        speculative_client = cache.get_http_client(speculative=True)
        assert speculative_client is not visible_client
        await cache.enqueue_prewarm([f"photo-{i}" for i in range(12)], None)
        await asyncio.wait_for(begun.wait(), 1)

        await asyncio.wait_for(cache.close(), 1)

        assert cancelled.is_set()
        assert visible_client.is_closed and speculative_client.is_closed
        assert not cache._pending and not cache._inflight

    asyncio.run(exercise())
