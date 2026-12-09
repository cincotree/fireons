import logging
from uuid import uuid4
import time
from collections.abc import Iterable
from datetime import date, timedelta
from decimal import Decimal, InvalidOperation

import httpx
from sqlalchemy import and_, or_, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from database.models import ExchangeRate
from database.session import session_context
from jobs.config import get_exchange_rate_settings

logger = logging.getLogger(__name__)

SOURCE_NAME = "frankfurter.dev"
PEG_SOURCE = "usd-peg"
BASE_CURRENCY = "USD"
SUPPORTED_CURRENCIES = ("INR", "USD", "EUR", "GBP", "JPY", "CAD", "AUD", "AED")
USD_PEGS = {"AED": Decimal("3.6725")}
LOOKBACK_DAYS = 10
RETRY_AFTER_FAILURE_SECONDS = 300

_failed_at: dict[tuple[date, str], float] = {}


def _recently_failed(key: tuple[date, str]) -> bool:
    failed = _failed_at.get(key)
    return failed is not None and time.monotonic() - failed < RETRY_AFTER_FAILURE_SECONDS


async def _fetch_series(
    base_url: str, currencies: set[str], start: date, end: date
) -> dict[str, dict[date, Decimal]]:
    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(
            f"{base_url.rstrip('/')}/{start.isoformat()}..{end.isoformat()}",
            params={"base": BASE_CURRENCY, "symbols": ",".join(sorted(currencies))},
        )
    response.raise_for_status()
    series: dict[str, dict[date, Decimal]] = {}
    for day, rates in (response.json().get("rates") or {}).items():
        for currency, value in rates.items():
            try:
                series.setdefault(currency, {})[date.fromisoformat(day)] = Decimal(str(value))
            except (ValueError, InvalidOperation):
                continue
    return series


async def _existing(session: AsyncSession, days: set[date], currencies: set[str]) -> set[tuple[date, str]]:
    result = await session.execute(
        select(ExchangeRate.date, ExchangeRate.from_currency, ExchangeRate.to_currency).where(
            and_(
                ExchangeRate.date.in_(days),
                or_(
                    and_(ExchangeRate.from_currency == BASE_CURRENCY, ExchangeRate.to_currency.in_(currencies)),
                    and_(ExchangeRate.to_currency == BASE_CURRENCY, ExchangeRate.from_currency.in_(currencies)),
                ),
            )
        )
    )
    return {
        (day, to_currency if from_currency == BASE_CURRENCY else from_currency)
        for day, from_currency, to_currency in result.all()
    }


async def ensure_rates(session: AsyncSession, currencies: Iterable[str], days: Iterable[date]) -> None:
    settings = get_exchange_rate_settings()
    if not settings.exchange_rate_lookup_enabled:
        return
    today = date.today()
    wanted_days = {min(day, today) for day in days}
    foreign = {c.upper() for c in currencies if c and c.upper() != BASE_CURRENCY}
    if not wanted_days or not foreign:
        return

    have = await _existing(session, wanted_days, foreign)
    missing: dict[str, list[date]] = {}
    for currency in foreign:
        for day in wanted_days:
            if (day, currency) not in have and not _recently_failed((day, currency)):
                missing.setdefault(currency, []).append(day)
    if not missing:
        return

    fetched = {c: d for c, d in missing.items() if c not in USD_PEGS}
    series: dict[str, dict[date, Decimal]] = {}
    if fetched:
        needed_days = {day for days_missing in fetched.values() for day in days_missing}
        try:
            series = await _fetch_series(
                settings.exchange_rate_history_api_url,
                set(fetched),
                min(needed_days) - timedelta(days=LOOKBACK_DAYS),
                max(needed_days),
            )
        except Exception as error:
            logger.warning("Exchange rate lookup failed: %s", type(error).__name__)

    rows = []
    for currency, days_missing in missing.items():
        peg = USD_PEGS.get(currency)
        known = sorted(series.get(currency, {}))
        for day in days_missing:
            if peg is not None:
                rate = peg
            else:
                usable = [d for d in known if d <= day]
                if not usable:
                    _failed_at[(day, currency)] = time.monotonic()
                    continue
                rate = series[currency][usable[-1]]
            rows.append(
                {
                    "id": str(uuid4()),
                    "date": day,
                    "from_currency": BASE_CURRENCY,
                    "to_currency": currency,
                    "rate": rate,
                    "source": PEG_SOURCE if peg is not None else SOURCE_NAME,
                }
            )
    if rows:
        await session.execute(
            pg_insert(ExchangeRate)
            .values(rows)
            .on_conflict_do_nothing(index_elements=["date", "from_currency", "to_currency"])
        )
        await session.commit()


async def refresh_supported_rates() -> None:
    async with session_context() as session:
        await ensure_rates(session, SUPPORTED_CURRENCIES, {date.today()})
