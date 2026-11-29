from contextlib import contextmanager
from datetime import datetime, timezone
from io import BytesIO
from unittest.mock import MagicMock, patch
from uuid import uuid4

import httpx
import numpy as np
import pytest
from celery.exceptions import Retry
from fastapi.testclient import TestClient
from PIL import Image

from app.api import tenant_admin
from app.api.app_session import authenticated, digest
from app.main import app
from app.services import drive_service
from app.workers import event_drive_tasks


class FakeCounterRedis:
    def __init__(self):
        self.strings = {}
        self.sets = {}

    async def set(self, key, value, ex=None):
        self.strings[key] = str(value)

    async def delete(self, *keys):
        for key in keys:
            self.strings.pop(key, None)
            self.sets.pop(key, None)

    async def aclose(self):
        return None

    def sadd(self, key, value):
        bucket = self.sets.setdefault(key, set())
        if value in bucket:
            return 0
        bucket.add(value)
        return 1

    def expire(self, key, ttl):
        return True

    def decr(self, key):
        current = int(self.strings.get(key, 0)) - 1
        self.strings[key] = str(current)
        return current

    def get(self, key):
        return self.strings.get(key)


class RecordingFaceStore:
    def __init__(self):
        self.saved = []
        self.statuses = []

    def save_event_face_encodings(self, **kwargs):
        self.saved.append(kwargs)
        return len(kwargs["encodings"])

    def update_event_index_status(self, tenant_id, event_id, status, photo_count=None):
        self.statuses.append((tenant_id, event_id, status))


@pytest.fixture
def isolated_worker(tmp_path, monkeypatch):
    fake_redis = FakeCounterRedis()
    store = RecordingFaceStore()
    monkeypatch.setattr(event_drive_tasks, "redis_event_client", fake_redis)
    monkeypatch.setattr(event_drive_tasks, "event_face_store", store)
    monkeypatch.setattr(event_drive_tasks.image_cache_service, "cache_dir", tmp_path / "thumbs")
    return fake_redis, store


def _make_jpeg_bytes() -> bytes:
    image = Image.new("RGB", (32, 32), color=(120, 180, 220))
    buf = BytesIO()
    image.save(buf, format="JPEG")
    return buf.getvalue()


def test_extract_folder_id_handles_urls_fbclid_and_bare_id():
    url_with_fbclid = (
        "https://drive.google.com/drive/folders/1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"
        "?fbclid=PAZXh0bgNhZW0CMTEAcGRvZg"
    )
    assert drive_service.extract_folder_id(url_with_fbclid) == "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"

    query_id_with_fbclid = (
        "https://drive.google.com/open?fbclid=FAKEID123&id=1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"
    )
    assert drive_service.extract_folder_id(query_id_with_fbclid) == "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"

    assert drive_service.extract_folder_id("1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM") == "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"


def test_parse_public_embedded_folder_extracts_title_and_images():
    html = """<!DOCTYPE html><html><head><title>16.10.2026 - siqui - Google Drive</title></head><body>
    <div class="flip-entries">
      <div class="flip-entry" id="entry-FILE_IMG_1">
        <a href="https://drive.google.com/file/d/FILE_IMG_1/view">
          <div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/image/jpeg"/></div>
          <div class="flip-entry-title">273A7563.jpg</div>
        </a>
      </div>
      <div class="flip-entry" id="entry-SUBFOLDER_1">
        <a href="https://drive.google.com/drive/folders/SUBFOLDER_1">
          <div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/vnd.google-apps.folder"/></div>
          <div class="flip-entry-title">Nested Folder</div>
        </a>
      </div>
      <div class="flip-entry" id="entry-DOC_1">
        <a href="https://drive.google.com/file/d/DOC_1/view">
          <div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/application/pdf"/></div>
          <div class="flip-entry-title">notes.pdf</div>
        </a>
      </div>
    </div></body></html>"""

    folder_name, files = drive_service.parse_public_embedded_folder(html)
    assert folder_name == "16.10.2026 - siqui"
    assert len(files) == 1
    assert files[0]["id"] == "FILE_IMG_1"
    assert files[0]["name"] == "273A7563.jpg"
    assert "FILE_IMG_1" in files[0]["webContentLink"]
    assert "FILE_IMG_1" in files[0]["thumbnailLink"]


def test_parse_public_embedded_folder_rejects_private_page():
    with pytest.raises(PermissionError):
        drive_service.parse_public_embedded_folder("<html><title>Sign in - Google Accounts</title></html>")


def test_admin_event_drive_endpoint_queues_public_folder_without_token(monkeypatch):
    fake_redis = FakeCounterRedis()
    queued_calls = []
    tid = uuid4()
    uid = uuid4()
    eid = uuid4()
    now = datetime.now(timezone.utc)
    csrf_value = "test-csrf-token"

    class FakeConn:
        def execute(self, query, params=None):
            result = MagicMock()
            if "SELECT 1 FROM events" in query:
                result.fetchone.return_value = (1,)
            elif "UPDATE events" in query:
                result.fetchone.return_value = (
                    eid,
                    "16.10.2026 - siqui",
                    "16-10-2026-siqui",
                    "published",
                    None,
                    "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM",
                    2,
                    0,
                    "indexing",
                    None,
                    now,
                    now,
                )
            return result

    @contextmanager
    def fake_admin_session(_auth):
        yield FakeConn(), tid, "owner"

    monkeypatch.setattr(tenant_admin.redis, "from_url", lambda *args, **kwargs: fake_redis)
    monkeypatch.setattr(tenant_admin, "admin_session", fake_admin_session)
    monkeypatch.setattr(tenant_admin.event_face_store, "reset_event_faces", lambda *args: None)
    monkeypatch.setattr(
        tenant_admin.index_event_drive_file,
        "delay",
        lambda **kwargs: queued_calls.append(kwargs),
    )

    sample_files = [
        {
            "id": "FILE_1",
            "name": "photo_1.jpg",
            "webContentLink": "https://drive.usercontent.google.com/download?id=FILE_1&export=download",
            "thumbnailLink": "https://drive.google.com/thumbnail?id=FILE_1&sz=w800",
        },
        {
            "id": "FILE_2",
            "name": "photo_2.jpg",
            "webContentLink": "https://drive.usercontent.google.com/download?id=FILE_2&export=download",
            "thumbnailLink": "https://drive.google.com/thumbnail?id=FILE_2&sz=w800",
        },
    ]

    app.dependency_overrides[authenticated] = lambda: (tid, uid, digest(csrf_value), "tok")
    try:
        client = TestClient(app)
        with patch.object(tenant_admin, "list_public_drive_folder", return_value=("16.10.2026 - siqui", sample_files)):
            response = client.post(
                f"/api/v1/admin/events/{eid}/drive",
                headers={
                    "Host": "siqui.localhost:3000",
                    "Origin": "https://siqui.localhost:3000",
                    "X-CSRF-Token": csrf_value,
                },
                json={
                    "drive_link": "https://drive.google.com/drive/folders/1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM?fbclid=XYZ"
                },
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 200
    body = response.json()
    assert body["total_files"] == 2
    assert body["event"]["drive_folder_id"] == "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"
    assert body["event"]["index_status"] == "indexing"
    assert fake_redis.get(f"event_remaining:{eid}") == "2"
    assert len(queued_calls) == 2
    assert queued_calls[0]["access_token"] is None
    assert queued_calls[0]["tenant_id"] == str(tid)
    assert queued_calls[0]["event_id"] == str(eid)


def test_index_event_drive_file_saves_faces_and_deduplicates_counter(isolated_worker):
    fake_redis, store = isolated_worker
    tid, eid = uuid4(), uuid4()
    fake_redis.strings[f"event_remaining:{eid}"] = "1"
    encoding = np.ones(128, dtype=np.float64) * 0.25

    with patch.object(event_drive_tasks, "download_drive_file", return_value=_make_jpeg_bytes()) as mock_dl, \
         patch.object(event_drive_tasks, "get_face_encodings", return_value=[encoding]):
        for _ in range(2):
            event_drive_tasks.index_event_drive_file.run(
                tenant_id=str(tid),
                event_id=str(eid),
                file_id="file-pub-1",
                file_name="img1.jpg",
                access_token=None,
            )

    assert mock_dl.call_count == 2
    assert fake_redis.get(f"event_remaining:{eid}") == "0"
    assert store.statuses == [(tid, eid, "ready")]
    assert store.saved[0]["tenant_id"] == tid
    assert store.saved[0]["event_id"] == eid
    assert store.saved[0]["file_id"] == "file-pub-1"


def test_index_event_drive_file_retries_without_decrementing_counter_on_transient_error(isolated_worker):
    fake_redis, store = isolated_worker
    tid, eid = uuid4(), uuid4()
    fake_redis.strings[f"event_remaining:{eid}"] = "1"

    with patch.object(event_drive_tasks, "download_drive_file", side_effect=httpx.ConnectTimeout("timeout")), \
         patch.object(event_drive_tasks.index_event_drive_file, "retry", side_effect=Retry()) as mock_retry:
        with pytest.raises(Retry):
            event_drive_tasks.index_event_drive_file.run(
                tenant_id=str(tid),
                event_id=str(eid),
                file_id="file-retry-1",
                file_name="retry.jpg",
                access_token=None,
            )

    assert mock_retry.called
    assert fake_redis.get(f"event_remaining:{eid}") == "1"
    assert store.statuses == []
    assert store.saved == []
