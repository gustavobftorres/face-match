from datetime import timedelta
from uuid import uuid4

import httpx
import pytest

from app.services import drive_service
from app.workers import event_drive_tasks
from app.workers.event_drive_tasks import MAX_ATTEMPTS, RunKey


def test_extract_folder_id_handles_urls_fbclid_and_bare_id():
    url_with_fbclid = (
        "https://drive.google.com/drive/folders/1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM?fbclid=PAZXh0bgNhZW0CMTEAcGRvZg"
    )
    assert drive_service.extract_folder_id(url_with_fbclid) == "1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"

    query_id_with_fbclid = "https://drive.google.com/open?fbclid=FAKEID123&id=1Mrnep4qIADsLTHyGvfldMZ-e0O5bakFM"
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


@pytest.mark.parametrize(("attempt", "delay"), [(1, timedelta(seconds=15)), (MAX_ATTEMPTS, None)])
def test_worker_retries_rate_limits_with_a_durable_due_time(monkeypatch, attempt, delay):
    key = RunKey(uuid4(), uuid4(), uuid4())
    lease = uuid4()
    store = event_drive_tasks.drive_index_store
    monkeypatch.setattr(store, "claim_file", lambda *_: (None, attempt))

    def rate_limit(*_):
        request = httpx.Request("GET", "https://example.test/")
        response = httpx.Response(429, request=request)
        response.raise_for_status()

    calls = []
    monkeypatch.setattr(event_drive_tasks, "download_drive_file", rate_limit)
    monkeypatch.setattr(store, "complete_file", lambda *args, **kwargs: calls.append((args, kwargs)))
    event_drive_tasks.index_event_drive_file.run(*map(str, key.params), "file", str(lease))
    assert calls == [
        ((key, "file", lease), {"encodings": (), "error_code": "drive_download_failed", "retry_delay": delay})
    ]


def test_worker_classifies_invalid_image_as_failure(monkeypatch):
    store = event_drive_tasks.drive_index_store
    monkeypatch.setattr(store, "claim_file", lambda *_: (None, 1))
    monkeypatch.setattr(event_drive_tasks, "download_drive_file", lambda *_: b"not an image")
    calls = []
    monkeypatch.setattr(store, "complete_file", lambda *_, **kwargs: calls.append(kwargs))
    key = RunKey(uuid4(), uuid4(), uuid4())
    event_drive_tasks.index_event_drive_file.run(*map(str, key.params), "file", str(uuid4()))
    assert calls == [{"encodings": (), "error_code": "face_processing_failed", "retry_delay": None}]
