import re
import secrets
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException

from app.api.tenant_context import tenant_id_for_host
from app.core.config import settings
from app.db.session import tenant_session
from app.schemas.requests import CreateOrderRequest
from app.services.event_face_store import hash_grant_token
from app.services.payment_gateway import calculate_order_pricing, payment_gateway

router = APIRouter()
_EMAIL = re.compile(r'^[^@\s,;<>()\[\]\\"]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\.[a-z]{2,}$')


def _serialize_order(row, items: list[dict], download_grant: str | None = None) -> dict:
    payload = {
        "order_id": str(row[0]),
        "event_id": str(row[1]),
        "buyer_email": row[2],
        "buyer_name": row[3],
        "status": row[4],
        "subtotal_cents": int(row[5]),
        "platform_fee_cents": int(row[6]),
        "total_cents": int(row[7]),
        "fee_passed_to_buyer": bool(row[8]),
        "gateway_name": row[9],
        "gateway_reference": row[10],
        "pix_code": row[11],
        "created_at": row[12].isoformat() if row[12] else None,
        "paid_at": row[13].isoformat() if row[13] else None,
        "items": items,
    }
    if download_grant is not None:
        payload["download_grant"] = download_grant
    return payload


@router.post("/public/events/{event_id}/orders", status_code=201)
def create_public_order(
    event_id: UUID,
    body: CreateOrderRequest,
    tid: UUID = Depends(tenant_id_for_host),
):
    buyer_email = body.buyer_email.strip().lower()
    if not _EMAIL.fullmatch(buyer_email):
        raise HTTPException(422, "Informe um e-mail válido para receber o comprovante.")
    distinct_ids = list(dict.fromkeys(fid.strip() for fid in body.file_ids if fid.strip()))
    if not distinct_ids:
        raise HTTPException(422, "Selecione ao menos uma foto.")
    if any(not re.fullmatch(r"[A-Za-z0-9_-]+", fid) for fid in distinct_ids):
        raise HTTPException(400, "Invalid file ID")

    with tenant_session(settings.DATABASE_URL, tid) as conn:
        event = conn.execute(
            """SELECT name, delivery_mode, price_per_photo_cents, bundle_pricing
               FROM events
               WHERE id = %s AND status = 'published'""",
            (event_id,),
        ).fetchone()
        if not event:
            raise HTTPException(404, "Event not found")
        event_name, delivery_mode, unit_price_cents, bundle_pricing = event
        if delivery_mode != "paid":
            raise HTTPException(409, "Este evento tem fotos gratuitas e não exige compra.")

        rows = conn.execute(
            """SELECT DISTINCT ON (file_id) file_id, file_name
               FROM (
                   SELECT file_id, file_name FROM event_photos WHERE tenant_id = %s AND event_id = %s AND file_id = ANY(%s)
                   UNION ALL
                   SELECT file_id, file_name FROM event_faces WHERE tenant_id = %s AND event_id = %s AND file_id = ANY(%s)
               ) src
               ORDER BY file_id""",
            (tid, event_id, distinct_ids, tid, event_id, distinct_ids),
        ).fetchall()
        found = {row[0]: row[1] for row in rows}
        missing = [fid for fid in distinct_ids if fid not in found]
        if missing:
            raise HTTPException(404, "Uma ou mais fotos selecionadas não pertencem a este evento.")

        pricing = calculate_order_pricing(
            len(distinct_ids),
            int(unit_price_cents or 0),
            bundle_pricing or [],
            pass_fee_to_buyer=body.fee_passed_to_buyer,
        )
        order_id = uuid4()
        charge = payment_gateway.create_pix_charge(
            order_id=order_id,
            amount_cents=pricing.total_cents,
            description=event_name,
            buyer_email=buyer_email,
        )
        order_row = conn.execute(
            """INSERT INTO orders (
                   tenant_id, id, event_id, buyer_email, buyer_name, status,
                   subtotal_cents, platform_fee_cents, total_cents, fee_passed_to_buyer,
                   gateway_name, gateway_reference, pix_code
               )
               VALUES (%s, %s, %s, %s, %s, 'pending', %s, %s, %s, %s, %s, %s, %s)
               RETURNING id, event_id, buyer_email, buyer_name, status,
                         subtotal_cents, platform_fee_cents, total_cents, fee_passed_to_buyer,
                         gateway_name, gateway_reference, pix_code, created_at, paid_at""",
            (
                tid,
                order_id,
                event_id,
                buyer_email,
                (body.buyer_name or "").strip() or None,
                pricing.subtotal_cents,
                pricing.platform_fee_cents,
                pricing.total_cents,
                body.fee_passed_to_buyer,
                charge.gateway_name,
                charge.reference,
                charge.pix_code,
            ),
        ).fetchone()

        with conn.cursor() as cur:
            cur.executemany(
                """INSERT INTO order_items (tenant_id, order_id, event_id, file_id, file_name, unit_price_cents)
                   VALUES (%s, %s, %s, %s, %s, %s)""",
                [
                    (tid, order_id, event_id, fid, found[fid], pricing.effective_unit_price_cents)
                    for fid in distinct_ids
                ],
            )
    items = [
        {"file_id": fid, "file_name": found[fid], "unit_price_cents": pricing.effective_unit_price_cents}
        for fid in distinct_ids
    ]
    return _serialize_order(order_row, items)


@router.get("/public/events/{event_id}/orders/{order_id}")
def get_public_order(
    event_id: UUID,
    order_id: UUID,
    tid: UUID = Depends(tenant_id_for_host),
):
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = conn.execute(
            """SELECT id, event_id, buyer_email, buyer_name, status,
                      subtotal_cents, platform_fee_cents, total_cents, fee_passed_to_buyer,
                      gateway_name, gateway_reference, pix_code, created_at, paid_at
               FROM orders
               WHERE id = %s AND event_id = %s""",
            (order_id, event_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Order not found")
        item_rows = conn.execute(
            "SELECT file_id, file_name, unit_price_cents FROM order_items WHERE order_id = %s ORDER BY file_id",
            (order_id,),
        ).fetchall()
    items = [{"file_id": r[0], "file_name": r[1], "unit_price_cents": int(r[2])} for r in item_rows]
    return _serialize_order(row, items)


@router.post("/public/events/{event_id}/orders/{order_id}/confirm-mock")
def confirm_mock_order(
    event_id: UUID,
    order_id: UUID,
    tid: UUID = Depends(tenant_id_for_host),
):
    if settings.PAYMENT_GATEWAY_MODE != "mock":
        raise HTTPException(404, "Not found")
    grant_token = secrets.token_urlsafe(32)
    token_hash = hash_grant_token(grant_token)
    with tenant_session(settings.DATABASE_URL, tid) as conn:
        row = conn.execute(
            """UPDATE orders
               SET status = 'paid', paid_at = COALESCE(paid_at, now())
               WHERE id = %s AND event_id = %s AND status IN ('pending', 'paid')
               RETURNING id, event_id, buyer_email, buyer_name, status,
                         subtotal_cents, platform_fee_cents, total_cents, fee_passed_to_buyer,
                         gateway_name, gateway_reference, pix_code, created_at, paid_at""",
            (order_id, event_id),
        ).fetchone()
        if not row:
            raise HTTPException(404, "Order not found")
        conn.execute(
            """INSERT INTO download_grants (token_hash, tenant_id, order_id, event_id, expires_at)
               VALUES (%s, %s, %s, %s, now() + interval '7 days')""",
            (token_hash, tid, order_id, event_id),
        )
        item_rows = conn.execute(
            "SELECT file_id, file_name, unit_price_cents FROM order_items WHERE order_id = %s ORDER BY file_id",
            (order_id,),
        ).fetchall()
    items = [{"file_id": r[0], "file_name": r[1], "unit_price_cents": int(r[2])} for r in item_rows]
    return _serialize_order(row, items, download_grant=grant_token)
