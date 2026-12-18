from io import BytesIO
from unittest.mock import MagicMock
from uuid import uuid4

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from app.api import hub, public_events, public_orders, tenant_admin
from app.api.tenant_context import tenant_id_for_host
from app.main import app
from app.services.payment_gateway import MockPaymentGateway, calculate_order_pricing, normalize_bundle_pricing
from app.services.storage_service import LocalDiskStorage, build_storage_key, render_jpeg_variant
from app.workers import event_drive_tasks


def _make_jpeg(color=(180, 70, 40), size=(640, 420)) -> bytes:
    buf = BytesIO()
    Image.new("RGB", size, color=color).save(buf, format="JPEG")
    return buf.getvalue()


def test_local_disk_storage_roundtrip_and_traversal_guard(tmp_path):
    store = LocalDiskStorage(tmp_path)
    key = build_storage_key(uuid4(), uuid4(), "up_abc123", "thumb")
    payload = _make_jpeg()
    assert not store.exists(key)
    store.put_bytes(key, payload)
    assert store.exists(key)
    assert store.get_bytes(key) == payload
    store.delete(key)
    assert not store.exists(key)
    with pytest.raises(ValueError):
        store.put_bytes("../escape.jpg", payload)


def test_watermarked_variant_differs_from_clean_variant():
    raw = _make_jpeg(size=(900, 600))
    clean = render_jpeg_variant(raw, 480)
    watermarked = render_jpeg_variant(raw, 480, watermark_label="SIQUI")
    assert clean != watermarked
    with Image.open(BytesIO(watermarked)) as img:
        assert max(img.size) == 480


def test_order_pricing_progressive_bundles_and_fee_modes():
    tiers = normalize_bundle_pricing(
        [
            {"min_qty": 5, "unit_price_cents": 1200},
            {"min_qty": 3, "unit_price_cents": 1500},
        ]
    )
    assert tiers == [
        {"min_qty": 3, "unit_price_cents": 1500},
        {"min_qty": 5, "unit_price_cents": 1200},
    ]
    single = calculate_order_pricing(2, 2000, tiers, fee_rate=0.10, pass_fee_to_buyer=True)
    assert single.effective_unit_price_cents == 2000
    assert single.subtotal_cents == 4000
    assert single.platform_fee_cents == 400
    assert single.total_cents == 4400

    pack = calculate_order_pricing(5, 2000, tiers, fee_rate=0.10, pass_fee_to_buyer=False)
    assert pack.effective_unit_price_cents == 1200
    assert pack.subtotal_cents == 6000
    assert pack.platform_fee_cents == 600
    assert pack.total_cents == 6000

    charge = MockPaymentGateway().create_pix_charge(
        order_id=uuid4(),
        amount_cents=pack.total_cents,
        description="Corrida Beira-Mar",
        buyer_email="atleta@example.com",
    )
    assert charge.gateway_name == "mock"
    assert "BR.GOV.BCB.PIX" in charge.pix_code
    assert "60.00" in charge.pix_code


def test_multi_selfie_search_and_lgpd_consent(monkeypatch):
    tid, eid = uuid4(), uuid4()
    app.dependency_overrides[tenant_id_for_host] = lambda: tid
    captured = {}

    def fake_search(_tid, _eid, encodings, tolerance):
        captured["count"] = len(encodings) if isinstance(encodings, list) else 1
        captured["tolerance"] = tolerance
        return (
            12,
            None,
            [
                {
                    "file_id": "up_1",
                    "file_name": "perfil.jpg",
                    "download_url": None,
                    "thumbnail_url": None,
                    "confidence": 0.91,
                    "needs_review": False,
                }
            ],
        )

    monkeypatch.setattr(public_events.event_face_store, "is_published_event", lambda *_: True)
    monkeypatch.setattr(public_events.event_face_store, "search_event_faces", fake_search)
    monkeypatch.setattr(public_events, "encode_selfie", lambda _: np.zeros(128))
    monkeypatch.setattr(public_events.settings, "PREWARM_THUMBNAILS_ON_SEARCH", False)
    try:
        client = TestClient(app)
        denied = client.post(
            f"/api/v1/public/events/{eid}/search",
            headers={"Host": "siqui.localhost:3000"},
            json={"target_faces": ["eA=="], "consent_accepted": False},
        )
        assert denied.status_code == 422

        ok = client.post(
            f"/api/v1/public/events/{eid}/search",
            headers={"Host": "siqui.localhost:3000"},
            json={"target_faces": ["eA==", "eQ==", "eg=="], "consent_accepted": True},
        )
        assert ok.status_code == 200
        body = ok.json()
        assert body["selfies_used"] == 3
        assert captured["count"] == 3
    finally:
        app.dependency_overrides.clear()


def test_paid_event_blocks_full_download_without_grant_and_watermarks_thumb(tmp_path, monkeypatch):
    tid, eid = uuid4(), uuid4()
    store = LocalDiskStorage(tmp_path)
    original_key = build_storage_key(tid, eid, "up_paid1", "original")
    raw = _make_jpeg()
    store.put_bytes(original_key, raw)

    monkeypatch.setattr(public_events, "storage_service", store)
    monkeypatch.setattr(
        public_events.event_face_store,
        "get_event_file_meta",
        lambda *_args: {
            "file_name": "corrida-01.jpg",
            "access_token": None,
            "delivery_mode": "paid",
            "watermark_enabled": True,
            "price_per_photo_cents": 1500,
            "tenant_name": "AnyClub",
            "storage_key_original": original_key,
            "storage_key_thumb": None,
            "storage_key_preview": None,
            "storage_key_watermarked_thumb": None,
            "storage_key_watermarked_preview": None,
        },
    )
    monkeypatch.setattr(
        public_events.event_face_store,
        "has_valid_download_grant",
        lambda _t, _e, _f, grant: grant == "valid-token-123",
    )
    monkeypatch.setattr(public_events, "_safe_record_download", lambda *_: None)
    app.dependency_overrides[tenant_id_for_host] = lambda: tid
    try:
        client = TestClient(app)
        blocked = client.get(
            f"/api/v1/public/events/{eid}/images/up_paid1?size=full&download=true",
            headers={"Host": "anyclub.localhost:3000"},
        )
        assert blocked.status_code == 402

        unlocked = client.get(
            f"/api/v1/public/events/{eid}/images/up_paid1?size=full&download=true&grant=valid-token-123",
            headers={"Host": "anyclub.localhost:3000"},
        )
        assert unlocked.status_code == 200
        assert unlocked.content == raw
        assert unlocked.headers["cache-control"] == "private, no-store"

        thumb = client.get(
            f"/api/v1/public/events/{eid}/images/up_paid1?size=thumb",
            headers={"Host": "anyclub.localhost:3000"},
        )
        assert thumb.status_code == 200
        assert thumb.content != render_jpeg_variant(raw, 480)
    finally:
        app.dependency_overrides.clear()


def test_hub_category_filter_and_self_service_signup(monkeypatch):
    tid1, tid2 = uuid4(), uuid4()
    rows = [
        (tid1, "Siqui", "siqui", "siqui.localhost", "siqui", None, None, "siqui", {}, 1, False, 1, [], "festas"),
        (
            tid2,
            "AnyClub",
            "anyclub",
            "anyclub.localhost",
            "anyclub",
            None,
            None,
            "anyclub",
            {},
            1,
            False,
            1,
            [],
            "esportes",
        ),
    ]
    monkeypatch.setattr(hub, "fetch_hub_client_rows", lambda: rows)

    client = TestClient(app)
    filtered = client.get("/api/v1/hub/clients?category=esportes", headers={"Host": "localhost:3000"})
    assert filtered.status_code == 200
    assert [c["slug"] for c in filtered.json()["clients"]] == ["anyclub"]

    invalid_cat = client.get("/api/v1/hub/clients?category=invalida", headers={"Host": "localhost:3000"})
    assert invalid_cat.status_code == 422

    reserved = client.post(
        "/api/v1/hub/signup",
        headers={"Host": "localhost:3000"},
        json={
            "name": "Admin Co",
            "slug": "admin",
            "owner_email": "owner@example.com",
            "password": "strongpassword123",
            "category": "festas",
        },
    )
    assert reserved.status_code == 422

    new_tid = uuid4()
    fake_conn = MagicMock()
    fake_conn.__enter__.return_value = fake_conn
    fake_conn.transaction.return_value.__enter__.return_value = None
    fake_conn.execute.return_value.fetchone.return_value = (new_tid,)
    monkeypatch.setattr(hub, "pooled_connection", lambda _url: fake_conn)

    created = client.post(
        "/api/v1/hub/signup",
        headers={"Host": "localhost:3000"},
        json={
            "name": "Floripa Run",
            "slug": "floripa-run",
            "owner_email": "contato@floriparun.com",
            "password": "strongpassword123",
            "category": "esportes",
            "listed_on_hub": True,
        },
    )
    assert created.status_code == 201
    data = created.json()
    assert data["tenant_id"] == str(new_tid)
    assert data["hostname"] == "floripa-run.localhost"
    assert data["panel_url"] == "http://floripa-run.localhost:3000/painel"


def test_confirm_mock_order_disabled_when_not_mock(monkeypatch):
    tid, eid, oid = uuid4(), uuid4(), uuid4()
    app.dependency_overrides[tenant_id_for_host] = lambda: tid
    monkeypatch.setattr(public_orders.settings, "PAYMENT_GATEWAY_MODE", "pagarme")
    try:
        client = TestClient(app)
        resp = client.post(
            f"/api/v1/public/events/{eid}/orders/{oid}/confirm-mock",
            headers={"Host": "anyclub.localhost:3000"},
        )
        assert resp.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_removal_request_rejects_unknown_photo(monkeypatch):
    tid, eid = uuid4(), uuid4()
    app.dependency_overrides[tenant_id_for_host] = lambda: tid
    monkeypatch.setattr(public_events.event_face_store, "get_event_file_meta", lambda *_: None)
    try:
        client = TestClient(app)
        resp = client.post(
            f"/api/v1/public/events/{eid}/removal-requests",
            headers={"Host": "siqui.localhost:3000"},
            json={"file_id": "missing123", "requester_contact": "pessoa@example.com"},
        )
        assert resp.status_code == 404
    finally:
        app.dependency_overrides.clear()


def test_event_create_validates_delivery_mode_bundles_and_retention():
    valid = tenant_admin.EventCreate(
        name="Corrida 10K",
        slug="corrida-10k",
        delivery_mode="paid",
        price_per_photo_cents=1500,
        bundle_pricing=[{"min_qty": 5, "unit_price_cents": 1000}, {"min_qty": 3, "unit_price_cents": 1200}],
        retention_days=60,
    )
    assert valid.bundle_pricing == [
        {"min_qty": 3, "unit_price_cents": 1200},
        {"min_qty": 5, "unit_price_cents": 1000},
    ]
    assert valid.retention_days == 60

    with pytest.raises(ValidationError):
        tenant_admin.EventCreate(name="Bad", slug="bad", delivery_mode="subscription")

    with pytest.raises(ValidationError):
        tenant_admin.EventCreate(name="Bad", slug="bad", retention_days=0)


def test_direct_photo_upload_generates_watermarked_variants_and_vectors(tmp_path, monkeypatch):
    store = LocalDiskStorage(tmp_path)
    monkeypatch.setattr(tenant_admin, "storage_service", store)
    monkeypatch.setattr(tenant_admin, "encode_event_photo", lambda _: [np.ones(128)])

    result = tenant_admin._process_direct_photo(
        uuid4(),
        uuid4(),
        "chegada.jpg",
        _make_jpeg(size=(1200, 800)),
        needs_watermark=True,
        watermark_label="AnyClub",
    )
    assert result["file_id"].startswith("up_")
    assert result["file_name"] == "chegada.jpg"
    assert len(result["vectors"]) == 1
    assert store.exists(result["key_original"])
    assert store.exists(result["key_thumb"])
    assert store.exists(result["key_preview"])
    assert store.exists(result["key_wm_thumb"])
    assert store.exists(result["key_wm_preview"])
    assert store.get_bytes(result["key_thumb"]) != store.get_bytes(result["key_wm_thumb"])


def test_purge_expired_events_task_processes_due_events(monkeypatch):
    due = [(uuid4(), uuid4()), (uuid4(), uuid4())]
    purged = []
    monkeypatch.setattr(event_drive_tasks.event_face_store, "list_expired_events", lambda: due)
    monkeypatch.setattr(
        event_drive_tasks.event_face_store,
        "purge_expired_event",
        lambda tid, eid: purged.append((tid, eid)) or 5,
    )
    event_drive_tasks.purge_expired_events()
    assert purged == due


def test_serialize_public_event_includes_preview_file_ids():
    eid = uuid4()
    row = (
        eid,
        "16.10.2026 - siqui",
        "16-10-2026-siqui",
        None,
        792,
        2346,
        "ready",
        None,
        None,
        "free",
        False,
        0,
        [],
        90,
        None,
        ["f1", "f2", "f3"],
    )
    payload = public_events._serialize_public_event(row)
    assert payload["id"] == str(eid)
    assert payload["preview_file_ids"] == ["f1", "f2", "f3"]
