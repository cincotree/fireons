from dataclasses import dataclass, field
from decimal import Decimal
from typing import Any

from fire_health.fund_types import FundType, fund_type, fund_type_for_category

INDIAN_STOCKS = "in"
INTERNATIONAL_STOCKS = "intl"
REAL_ESTATE = "re"
DEBT = "debt"
RETIREMENT = "ret"
GOLD = "gold"
CRYPTO = "crypto"
OTHER = "other"

_MIX_KEYS = {
    "indian_stocks": INDIAN_STOCKS,
    "international_stocks": INTERNATIONAL_STOCKS,
    "debt": DEBT,
    "gold": GOLD,
}

NPS_LOCK_AGE = 60


@dataclass(frozen=True)
class Classification:
    kind: str
    parts: dict[str, Decimal] = field(default_factory=dict)
    listed: bool = False
    lock_age: int | None = None
    fund_category: str | None = None
    needs_type: bool = False
    reason: str | None = None


def _investment(parts: dict[str, Decimal], **extra: Any) -> Classification:
    return Classification(kind="investment", parts=parts, **extra)


def _whole(asset_type: str, **extra: Any) -> Classification:
    return _investment({asset_type: Decimal("1")}, **extra)


def _not_counted(reason: str) -> Classification:
    return Classification(kind="not_counted", reason=reason)


def _from_fund_type(found: FundType | None) -> Classification:
    if found is None:
        return Classification(kind="investment", needs_type=True)
    return _investment({_MIX_KEYS[k]: v for k, v in found.mix.items()}, fund_category=found.category)


def _fund(label: str, meta: dict[str, Any] | None) -> Classification:
    chosen = (meta or {}).get("fund_category")
    if chosen:
        found = fund_type_for_category(chosen)
        if found is not None:
            return _from_fund_type(found)
    return _from_fund_type(fund_type(label))


def classify(name: str, account_type: str, meta: dict[str, Any] | None = None) -> Classification:
    segments = name.split(":")
    if account_type == "Liabilities":
        return Classification(kind="loan")
    if account_type != "Assets" or len(segments) < 2:
        return _not_counted("Not an asset we can place")

    group = segments[1].lower()
    sub = segments[2].lower() if len(segments) > 2 else ""
    label = segments[-1]

    if group in ("bank", "cash", "savings"):
        return Classification(kind="cash")
    if group == "deposit":
        return _whole(DEBT)
    if group == "retirement":
        if sub == "eps":
            return _not_counted("A pension paid later, not money you can draw on")
        if sub == "nps":
            return _whole(RETIREMENT, lock_age=NPS_LOCK_AGE)
        return _whole(RETIREMENT)
    if group == "insurance":
        return _not_counted("Insurance with investment mixed in")
    if group == "investment":
        if sub == "mutualfund":
            return _fund(label, meta)
        if sub == "etf":
            return _fund(label, meta)
        if sub == "equity":
            region = segments[3].lower() if len(segments) > 3 else ""
            return _whole(INTERNATIONAL_STOCKS if region == "us" else INDIAN_STOCKS)
        if sub in ("reit", "invit"):
            return _whole(REAL_ESTATE, listed=True)
        if sub == "sgb":
            return _whole(GOLD)
        return _fund(label, meta)
    if group == "real_estate":
        return _whole(REAL_ESTATE)
    if group == "crypto":
        return _whole(CRYPTO)
    if group == "vehicle":
        return _not_counted("You won't sell it to live on")
    if group == "other":
        return _whole(OTHER)
    return _not_counted("Not an asset we can place")
