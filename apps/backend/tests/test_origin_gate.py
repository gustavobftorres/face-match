import pytest
from fastapi import Depends, FastAPI, Request, WebSocket
from fastapi.testclient import TestClient
from pydantic import ValidationError
from starlette.websockets import WebSocketDisconnect

from app.api.hub import build_client_origin
from app.api.origin_gate import OriginGate
from app.api.tenant_context import build_hub_url, canonical_host
from app.core.config import Settings, settings

CURRENT = "c" * 48
PREVIOUS = "p" * 48


def build_app(calls: list[str]) -> FastAPI:
    app = FastAPI()
    app.add_middleware(OriginGate)

    def resolve_tenant(host: str = Depends(canonical_host)) -> str:
        calls.append(host)
        return host

    @app.get("/probe")
    def probe(request: Request, host: str = Depends(resolve_tenant)):
        return {
            "scheme": request.url.scheme,
            "host": host,
            "hub_url": build_hub_url(request),
            "client_origin": build_client_origin(request, "siqui", "siqui.facematch.example")[1],
            "saw_secret": "x-origin-verify" in request.headers,
        }

    @app.websocket("/socket")
    async def socket(websocket: WebSocket):
        calls.append("socket")
        await websocket.accept()
        await websocket.send_json(
            {"scheme": websocket.url.scheme, "saw_secret": "x-origin-verify" in websocket.headers}
        )
        await websocket.close()

    return app


def get(app: FastAPI, headers: dict[str, str]):
    return TestClient(app, base_url="http://siqui.facematch.example").get("/probe", headers=headers)


def test_gate_is_inactive_without_configured_secrets(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [])
    calls: list[str] = []
    response = get(build_app(calls), {"X-Forwarded-Proto": "https"})
    assert response.status_code == 200
    assert response.json()["scheme"] == "http"
    assert response.json()["hub_url"] == "http://facematch.example"
    assert calls == ["siqui.facematch.example"]


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"X-Origin-Verify": ""},
        {"X-Origin-Verify": "x" * 48},
        {"X-Origin-Verify": CURRENT[:-1]},
        {"X-Origin-Verify": CURRENT + "c"},
    ],
)
def test_gate_rejects_requests_without_the_secret_before_tenant_resolution(monkeypatch, headers):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    calls: list[str] = []
    response = get(build_app(calls), headers)
    assert response.status_code == 403
    assert response.text == "Forbidden"
    assert calls == []


def test_gate_rejects_duplicated_secret_headers(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    calls: list[str] = []
    client = TestClient(build_app(calls), base_url="http://siqui.facematch.example")
    response = client.get("/probe", headers=[("X-Origin-Verify", CURRENT), ("X-Origin-Verify", CURRENT)])
    assert response.status_code == 403
    assert calls == []


def test_gate_accepts_the_secret_and_hides_it_from_the_application(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    calls: list[str] = []
    response = get(build_app(calls), {"X-Origin-Verify": CURRENT})
    assert response.status_code == 200
    assert response.json()["saw_secret"] is False
    assert response.json()["scheme"] == "http"
    assert calls == ["siqui.facematch.example"]


def test_gate_accepts_every_configured_secret_during_rotation(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [PREVIOUS, CURRENT])
    for secret in (PREVIOUS, CURRENT):
        assert get(build_app([]), {"X-Origin-Verify": secret}).status_code == 200


def test_verified_origin_protocol_makes_generated_urls_https(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    response = get(build_app([]), {"X-Origin-Verify": CURRENT, "X-Forwarded-Proto": "https"})
    assert response.status_code == 200
    assert response.json()["scheme"] == "https"
    assert response.json()["hub_url"] == "https://facematch.example"
    assert response.json()["client_origin"] == "https://siqui.facematch.example"


@pytest.mark.parametrize("protocol", ["ftp", "https, http", "javascript"])
def test_unexpected_forwarded_protocol_is_ignored(monkeypatch, protocol):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    response = get(build_app([]), {"X-Origin-Verify": CURRENT, "X-Forwarded-Proto": protocol})
    assert response.status_code == 200
    assert response.json()["scheme"] == "http"


def test_forwarded_host_is_never_trusted(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    calls: list[str] = []
    response = get(
        build_app(calls),
        {
            "X-Origin-Verify": CURRENT,
            "X-Forwarded-Proto": "https",
            "X-Forwarded-Host": "anyclub.facematch.example",
            "Forwarded": "host=anyclub.facematch.example;proto=https",
        },
    )
    assert response.status_code == 200
    assert response.json()["host"] == "siqui.facematch.example"
    assert response.json()["client_origin"] == "https://siqui.facematch.example"
    assert calls == ["siqui.facematch.example"]


def test_application_mounts_the_gate_outermost():
    from app.main import app

    assert app.user_middleware[0].cls is OriginGate


@pytest.mark.parametrize("value", ['["short"]', '["' + "é" * 40 + '"]'])
def test_weak_origin_secrets_are_refused_at_startup(monkeypatch, value):
    monkeypatch.setenv("ORIGIN_VERIFY_SECRETS", value)
    with pytest.raises(ValidationError):
        Settings(_env_file=None)


def test_origin_secrets_load_from_a_json_list(monkeypatch):
    monkeypatch.setenv("ORIGIN_VERIFY_SECRETS", '["' + CURRENT + '","' + PREVIOUS + '"]')
    assert Settings(_env_file=None).ORIGIN_VERIFY_SECRETS == [CURRENT, PREVIOUS]


@pytest.mark.parametrize("headers", [{}, {"X-Origin-Verify": "x" * 48}])
def test_gate_closes_websockets_without_the_secret(monkeypatch, headers):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    calls: list[str] = []
    client = TestClient(build_app(calls), base_url="http://siqui.facematch.example")
    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect("/socket", headers=headers):
            pass
    assert closed.value.code == 1008
    assert calls == []


def test_gate_accepts_websockets_with_the_secret(monkeypatch):
    monkeypatch.setattr(settings, "ORIGIN_VERIFY_SECRETS", [CURRENT])
    calls: list[str] = []
    client = TestClient(build_app(calls), base_url="http://siqui.facematch.example")
    headers = {"X-Origin-Verify": CURRENT, "X-Forwarded-Proto": "https"}
    with client.websocket_connect("/socket", headers=headers) as websocket:
        assert websocket.receive_json() == {"scheme": "wss", "saw_secret": False}
    assert calls == ["socket"]
