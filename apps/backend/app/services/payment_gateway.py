from dataclasses import dataclass
from typing import Any, Protocol
from uuid import UUID

from app.core.config import settings


@dataclass(frozen=True)
class OrderPricing:
    effective_unit_price_cents: int
    subtotal_cents: int
    platform_fee_cents: int
    total_cents: int


@dataclass(frozen=True)
class ChargeResult:
    gateway_name: str
    reference: str
    pix_code: str


class PaymentGateway(Protocol):
    name: str

    def create_pix_charge(
        self,
        *,
        order_id: UUID,
        amount_cents: int,
        description: str,
        buyer_email: str,
    ) -> ChargeResult: ...


def normalize_bundle_pricing(raw: list[dict[str, Any]] | None) -> list[dict[str, int]]:
    if not raw:
        return []
    cleaned: dict[int, int] = {}
    for item in raw:
        if not isinstance(item, dict):
            raise ValueError("Invalid bundle tier")
        min_qty = item.get("min_qty")
        unit_price_cents = item.get("unit_price_cents")
        if not isinstance(min_qty, int) or isinstance(min_qty, bool) or min_qty < 2 or min_qty > 500:
            raise ValueError("bundle min_qty must be an integer between 2 and 500")
        if (
            not isinstance(unit_price_cents, int)
            or isinstance(unit_price_cents, bool)
            or unit_price_cents < 0
            or unit_price_cents > 10_000_000
        ):
            raise ValueError("bundle unit_price_cents must be a non-negative integer")
        cleaned[min_qty] = unit_price_cents
    return [{"min_qty": qty, "unit_price_cents": cleaned[qty]} for qty in sorted(cleaned)]


def calculate_order_pricing(
    item_count: int,
    unit_price_cents: int,
    bundle_pricing: list[dict[str, Any]] | None = None,
    *,
    fee_rate: float | None = None,
    pass_fee_to_buyer: bool = True,
) -> OrderPricing:
    if item_count <= 0:
        raise ValueError("At least one photo is required")
    if unit_price_cents < 0:
        raise ValueError("unit_price_cents must be non-negative")
    effective_unit = unit_price_cents
    for tier in normalize_bundle_pricing(bundle_pricing):
        if item_count >= tier["min_qty"] and tier["unit_price_cents"] <= effective_unit:
            effective_unit = tier["unit_price_cents"]
    subtotal = effective_unit * item_count
    rate = settings.PLATFORM_FEE_RATE if fee_rate is None else fee_rate
    fee = round(subtotal * rate)
    total = subtotal + fee if pass_fee_to_buyer else subtotal
    return OrderPricing(
        effective_unit_price_cents=effective_unit,
        subtotal_cents=subtotal,
        platform_fee_cents=fee,
        total_cents=total,
    )


class MockPaymentGateway:
    name = "mock"

    def create_pix_charge(
        self,
        *,
        order_id: UUID,
        amount_cents: int,
        description: str,
        buyer_email: str,
    ) -> ChargeResult:
        reference = f"MOCK-{order_id.hex[:12].upper()}"
        amount_str = f"{amount_cents / 100:.2f}"
        clean_desc = "".join(ch for ch in description.upper() if ch.isalnum())[:20] or "FACEMATCH"
        pix_code = (
            f"00020126580014BR.GOV.BCB.PIX0136facematch-local@pix.test"
            f"520400005303986540{len(amount_str):02d}{amount_str}5802BR"
            f"5910FACE MATCH6013FLORIANOPOLIS62160512{reference[:12]}6304MOCK{clean_desc[:4]}"
        )
        return ChargeResult(gateway_name=self.name, reference=reference, pix_code=pix_code)


payment_gateway: PaymentGateway = MockPaymentGateway()
