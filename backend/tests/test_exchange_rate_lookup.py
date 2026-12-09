from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import select

from database.models import ExchangeRate
from jobs import exchange_rate_lookup
from jobs.config import ExchangeRateSettings


@pytest.fixture
def real_lookup(monkeypatch):
    monkeypatch.setattr(
        exchange_rate_lookup,
        "get_exchange_rate_settings",
        lambda: ExchangeRateSettings(exchange_rate_lookup_enabled=True),
    )
    exchange_rate_lookup._failed_at.clear()
    return exchange_rate_lookup


async def _rates(session):
    result = await session.execute(select(ExchangeRate))
    return {(r.date, r.to_currency): r.rate for r in result.scalars()}


@pytest.mark.asyncio
async def test_one_request_covers_all_dates_and_fills_weekends(real_lookup, monkeypatch, session):
    friday = date(2024, 3, 1)
    saturday = date(2024, 3, 2)
    calls = []

    async def fake_fetch(base_url, currencies, start, end):
        calls.append((currencies, start, end))
        return {"EUR": {friday: Decimal("0.92")}, "INR": {friday: Decimal("82.87")}}

    monkeypatch.setattr(real_lookup, "_fetch_series", fake_fetch)
    await real_lookup.ensure_rates(session, {"EUR", "INR", "USD"}, {friday, saturday})

    assert len(calls) == 1
    assert calls[0][0] == {"EUR", "INR"}
    stored = await _rates(session)
    assert stored[(friday, "EUR")] == Decimal("0.92")
    assert stored[(saturday, "INR")] == Decimal("82.87")


@pytest.mark.asyncio
async def test_existing_rates_are_not_fetched_again(real_lookup, monkeypatch, session):
    day = date(2024, 3, 1)
    session.add(ExchangeRate(date=day, from_currency="USD", to_currency="EUR", rate=Decimal("0.9"), source="x"))
    await session.commit()

    async def boom(*args):
        raise AssertionError("should not fetch")

    monkeypatch.setattr(real_lookup, "_fetch_series", boom)
    await real_lookup.ensure_rates(session, {"EUR"}, {day})


@pytest.mark.asyncio
async def test_api_failure_is_swallowed_and_not_retried_immediately(real_lookup, monkeypatch, session):
    day = date.today() - timedelta(days=3)
    calls = []

    async def failing(*args):
        calls.append(1)
        raise RuntimeError("down")

    monkeypatch.setattr(real_lookup, "_fetch_series", failing)
    await real_lookup.ensure_rates(session, {"EUR"}, {day})
    await real_lookup.ensure_rates(session, {"EUR"}, {day})

    assert await _rates(session) == {}
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_pegged_currency_uses_fixed_rate_without_fetching(real_lookup, monkeypatch, session):
    day = date(2024, 3, 2)

    async def boom(*args):
        raise AssertionError("should not fetch")

    monkeypatch.setattr(real_lookup, "_fetch_series", boom)
    await real_lookup.ensure_rates(session, {"AED"}, {day})

    assert (await _rates(session))[(day, "AED")] == Decimal("3.6725")


@pytest.mark.asyncio
async def test_pegged_currency_is_not_requested_from_the_api(real_lookup, monkeypatch, session):
    day = date(2024, 3, 1)
    requested = []

    async def fake_fetch(base_url, currencies, start, end):
        requested.append(currencies)
        return {"EUR": {day: Decimal("0.92")}}

    monkeypatch.setattr(real_lookup, "_fetch_series", fake_fetch)
    await real_lookup.ensure_rates(session, {"AED", "EUR"}, {day})

    assert requested == [{"EUR"}]
    stored = await _rates(session)
    assert stored[(day, "AED")] == Decimal("3.6725")
    assert stored[(day, "EUR")] == Decimal("0.92")
