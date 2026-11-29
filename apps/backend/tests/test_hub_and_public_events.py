from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.api.app_session import tenant_id as session_tenant_id
from app.api.tenant_context import tenant_id_for_host
from app.main import app


RETIRED_LEGACY_ROUTES = [
    ("GET", "/api/v1/folders"),
    ("GET", "/api/v1/folders/abc123"),
    ("POST", "/api/v1/folders/index"),
    ("POST", "/api/v1/folders/abc123/search"),
    ("POST", "/api/v1/scan"),
    ("GET", "/api/v1/scan/abc123/status"),
    ("GET", "/api/v1/drive/image/abc123?size=thumb"),
    ("POST", "/api/v1/events/00000000-0000-0000-0000-000000000001/gallery/index"),
    ("GET", "/api/v1/events/00000000-0000-0000-0000-000000000001/gallery/jobs/latest"),
    ("POST", "/api/v1/events/00000000-0000-0000-0000-000000000001/gallery/search"),
    ("GET", "/api/v1/events/00000000-0000-0000-0000-000000000001"),
]


@pytest.mark.parametrize("method,path", RETIRED_LEGACY_ROUTES)
def test_retired_legacy_routes_are_not_mounted(method, path):
    client = TestClient(app)
    response = client.request(method, path, headers={"Host": "siqui.localhost:3000"}, json={})
    assert response.status_code == 404


def test_hub_clients_rejects_tenant_subdomain():
    client = TestClient(app)
    response = client.get("/api/v1/hub/clients", headers={"Host": "siqui.localhost:3000"})
    assert response.status_code == 404


def test_hub_clients_returns_formatted_clients_on_hub_host(monkeypatch):
    tid = uuid4()
    eid = uuid4()
    sample_row = (
        tid,
        "Siqui",
        "siqui",
        "siqui.localhost",
        "siqui",
        "Se não for quebrar, fica em casa!",
        "https://www.instagram.com/_siqui/",
        "siqui",
        {"primary": "#c83f0f", "background": "#fcf9f2"},
        1,
        False,
        1,
        [
            {
                "id": str(eid),
                "name": "16.10.2026 - siqui",
                "slug": "16-10-2026-siqui",
                "description": None,
                "photo_count": 792,
                "faces_count": 2346,
                "index_status": "ready",
                "indexed_at": "2026-11-13T12:06:40+00:00",
            }
        ],
    )
    monkeypatch.setattr("app.api.hub.fetch_hub_client_rows", lambda: [sample_row])
    client = TestClient(app)
    response = client.get("/api/v1/hub/clients", headers={"Host": "localhost:3000"})
    assert response.status_code == 200
    payload = response.json()
    assert len(payload["clients"]) == 1
    item = payload["clients"][0]
    assert item["slug"] == "siqui"
    assert item["url"] == "http://siqui.localhost:3000"
    assert item["recent_events"][0]["url"] == "http://siqui.localhost:3000/eventos/16-10-2026-siqui"


def test_admin_event_creation_requires_client_authentication():
    tid = uuid4()
    app.dependency_overrides[session_tenant_id] = lambda: tid
    try:
        client = TestClient(app)
        response = client.post(
            "/api/v1/admin/events",
            headers={"Host": "siqui.localhost:3000", "Origin": "http://siqui.localhost:3000"},
            json={"name": "Evento", "slug": "evento"},
        )
        assert response.status_code == 401
    finally:
        app.dependency_overrides.clear()


def test_public_event_image_rejects_unowned_file(monkeypatch):
    tid = uuid4()
    eid = uuid4()
    app.dependency_overrides[tenant_id_for_host] = lambda: tid
    monkeypatch.setattr("app.api.public_events.event_face_store.get_event_file_meta", lambda *_: None)
    try:
        client = TestClient(app)
        response = client.get(
            f"/api/v1/public/events/{eid}/images/nonexistentFile123",
            headers={"Host": "siqui.localhost:3000"},
        )
        assert response.status_code == 404
    finally:
        app.dependency_overrides.clear()
