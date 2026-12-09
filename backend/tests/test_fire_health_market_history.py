import asyncio
from datetime import timedelta
from decimal import Decimal

import pytest
import pytest_asyncio
from alembic import command
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app import app
from auth_utils import create_access_token
from database.models import Base, MarketHistoryYear, User
from database.session import get_session
from fire_health.market_history import yearly_returns
from tests.conftest import TEST_DATABASE_URL

URL = "/api/fire-health/market-history"


def _year(year: int, close: str, ppf: str = "8.00", inflation: str = "6.00") -> MarketHistoryYear:
    return MarketHistoryYear(
        year=year, sensex_close=Decimal(close), ppf_rate_pct=Decimal(ppf), inflation_pct=Decimal(inflation)
    )


class TestYearlyReturns:
    def test_stock_return_comes_from_consecutive_year_end_closes(self):
        returns = yearly_returns([_year(2007, "20286.99"), _year(2008, "9647.31", "8.00", "8.35")])

        assert [(r.year, r.stock_price_return_pct, r.safe_return_pct, r.inflation_pct) for r in returns] == [
            (2008, Decimal("-52.45"), Decimal("8.00"), Decimal("8.35"))
        ]

    def test_a_year_without_the_previous_close_is_skipped(self):
        returns = yearly_returns([_year(2001, "100"), _year(2003, "120"), _year(2004, "150")])

        assert [r.year for r in returns] == [2004]

    def test_rows_in_any_order_give_returns_in_year_order(self):
        returns = yearly_returns([_year(2012, "121"), _year(2010, "100"), _year(2011, "110")])

        assert [(r.year, r.stock_price_return_pct) for r in returns] == [
            (2011, Decimal("10.00")),
            (2012, Decimal("10.00")),
        ]

    def test_no_rows_give_no_returns(self):
        assert yearly_returns([]) == []


@pytest_asyncio.fixture
async def member(session: AsyncSession) -> User:
    user = User(email="fire-health-test@example.com", username="fire_health_test_user")
    session.add(user)
    await session.flush()
    return user


@pytest_asyncio.fixture
async def client(session: AsyncSession):
    async def override_get_session():
        yield session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


def _headers(user: User, expires: timedelta | None = None) -> dict:
    token = create_access_token(
        data={"sub": user.id, "username": user.username, "email": user.email}, expires_delta=expires
    )
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
class TestMarketHistoryApi:
    async def test_requires_authentication(self, client: AsyncClient):
        assert (await client.get(URL)).status_code in (401, 403)

    async def test_an_expired_token_is_unauthorized(self, client: AsyncClient, member: User):
        response = await client.get(URL, headers=_headers(member, timedelta(minutes=-1)))

        assert response.status_code == 401

    async def test_returns_each_year_with_its_sources(self, client: AsyncClient, session: AsyncSession, member: User):
        session.add_all([_year(2019, "41253.74"), _year(2020, "47751.33", "7.30", "6.62")])
        await session.flush()

        response = await client.get(URL, headers=_headers(member))

        assert response.status_code == 200
        body = response.json()
        assert body["years"] == [
            {"year": 2020, "stock_price_return_pct": "15.75", "safe_return_pct": "7.30", "inflation_pct": "6.62"}
        ]
        assert body["dividend_yield_pct"] == "1.5"
        assert set(body["sources"]) == {"stocks", "safe", "inflation"}

    async def test_an_empty_table_returns_no_years(self, client: AsyncClient, member: User):
        response = await client.get(URL, headers=_headers(member))

        assert response.status_code == 200
        assert response.json()["years"] == []


async def _drop_all() -> None:
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        async with engine.begin() as connection:
            await connection.run_sync(Base.metadata.drop_all)
            await connection.execute(text("DROP TABLE IF EXISTS alembic_version"))
    finally:
        await engine.dispose()


async def _seeded_rows() -> list[tuple]:
    engine = create_async_engine(TEST_DATABASE_URL)
    try:
        async with engine.connect() as connection:
            result = await connection.execute(
                text("SELECT year, sensex_close, ppf_rate_pct, inflation_pct FROM market_history ORDER BY year")
            )
            return [tuple(row) for row in result]
    finally:
        await engine.dispose()


def test_the_migrations_load_every_year_from_1979_to_2025(engine, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL)
    from database.config import get_settings

    get_settings.cache_clear()
    try:
        asyncio.run(_drop_all())
        command.upgrade(Config("alembic.ini"), "head")
        rows = asyncio.run(_seeded_rows())
    finally:
        asyncio.run(_drop_all())
        get_settings.cache_clear()

    assert [row[0] for row in rows] == list(range(1979, 2026))
    assert all(close > 0 and ppf > 0 for _, close, ppf, _ in rows)
    by_year = {row[0]: row for row in rows}
    assert by_year[2008][1:] == (Decimal("9647.31"), Decimal("8.00"), Decimal("8.35"))
    assert by_year[1990][2] == Decimal("12.00")
    assert by_year[2025][2:] == (Decimal("7.10"), Decimal("2.40"))

    returns = yearly_returns(
        _year(year, str(close), str(ppf), str(inflation)) for year, close, ppf, inflation in rows
    )
    assert [r.year for r in returns] == list(range(1980, 2026))
