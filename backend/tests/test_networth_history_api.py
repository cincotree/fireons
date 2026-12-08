from datetime import date, timedelta

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app import app
from auth_utils import create_access_token
from database.models import User
from database.session import get_session
from tests.conftest import grant_net_worth_consent


@pytest_asyncio.fixture
async def test_user(session: AsyncSession) -> User:
    user = User(email="history-test@example.com", username="history_test_user")
    session.add(user)
    await session.flush()
    await grant_net_worth_consent(session, user)
    return user


@pytest_asyncio.fixture
async def client(session: AsyncSession):
    async def override_get_session():
        yield session

    app.dependency_overrides[get_session] = override_get_session
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def auth_headers(test_user: User) -> dict:
    token = create_access_token(
        data={"sub": test_user.id, "username": test_user.username, "email": test_user.email}
    )
    return {"Authorization": f"Bearer {token}"}


async def _account_with_balances(
    client: AsyncClient, headers: dict, name: str, currency: str, balances: list[tuple[date, str]]
) -> str:
    response = await client.post(
        "/api/accounts", headers=headers, json={"name": name, "currency": currency}
    )
    assert response.status_code == 200
    account_id = response.json()["id"]
    for on, amount in balances:
        response = await client.post(
            f"/api/accounts/{account_id}/balance",
            headers=headers,
            json={"amount": amount, "currency": currency, "date": on.isoformat()},
        )
        assert response.status_code == 200
    return account_id


@pytest.mark.asyncio
class TestNetWorthHistoryCategories:
    async def test_requires_authentication(self, client: AsyncClient):
        response = await client.get("/api/networth-history?currency=INR")

        assert response.status_code == 401

    async def test_rejects_malformed_start_date(self, client: AsyncClient, auth_headers: dict):
        response = await client.get(
            "/api/networth-history?currency=INR&start_date=not-a-date", headers=auth_headers
        )

        assert response.status_code == 422

    async def test_each_snapshot_sums_accounts_by_category(
        self, client: AsyncClient, auth_headers: dict
    ):
        today = date.today()
        await _account_with_balances(
            client, auth_headers, "Assets:Mutual funds:Index", "INR", [(today - timedelta(days=10), "1000")]
        )
        await _account_with_balances(
            client, auth_headers, "Assets:Mutual funds:ELSS", "INR", [(today - timedelta(days=5), "500")]
        )
        await _account_with_balances(
            client, auth_headers, "Liabilities:Home loan:SBI", "INR", [(today - timedelta(days=5), "300")]
        )

        response = await client.get(
            f"/api/networth-history?currency=INR&start_date={(today - timedelta(days=30)).isoformat()}",
            headers=auth_headers,
        )

        assert response.status_code == 200
        body = response.json()
        assert body["baseline"] is None
        first, second = body["data"]
        assert first["categories"] == {"Assets:Mutual funds": 1000.0}
        assert second["categories"] == {
            "Assets:Mutual funds": 1500.0,
            "Liabilities:Home loan": 300.0,
        }
        assert second["net_worth"] == 1200.0

    async def test_baseline_reports_balances_held_before_the_range(
        self, client: AsyncClient, auth_headers: dict
    ):
        today = date.today()
        start = today - timedelta(days=30)
        await _account_with_balances(
            client,
            auth_headers,
            "Assets:Bank:HDFC",
            "INR",
            [(today - timedelta(days=90), "2000"), (today - timedelta(days=3), "2500")],
        )

        response = await client.get(
            f"/api/networth-history?currency=INR&start_date={start.isoformat()}",
            headers=auth_headers,
        )

        body = response.json()
        assert body["baseline"] == {
            "date": (start - timedelta(days=1)).isoformat(),
            "total_assets": 2000.0,
            "total_liabilities": 0.0,
            "net_worth": 2000.0,
            "categories": {"Assets:Bank": 2000.0},
        }
        assert [entry["categories"] for entry in body["data"]] == [{"Assets:Bank": 2500.0}]

    async def test_account_without_exchange_rate_is_left_out_of_categories(
        self, client: AsyncClient, auth_headers: dict
    ):
        today = date.today()
        account_id = await _account_with_balances(
            client, auth_headers, "Assets:Bank:Abroad", "GBP", [(today - timedelta(days=2), "100")]
        )
        await _account_with_balances(
            client, auth_headers, "Assets:Bank:Local", "CAD", [(today - timedelta(days=2), "50")]
        )

        response = await client.get("/api/networth-history?currency=CAD", headers=auth_headers)

        body = response.json()
        assert body["data"][-1]["categories"] == {"Assets:Bank": 50.0}
        assert account_id in body["accounts_with_missing_rates"]


@pytest.mark.asyncio
async def test_history_converts_through_usd_when_rates_are_fetched_on_demand(
    client: AsyncClient, auth_headers: dict, monkeypatch
):
    from decimal import Decimal
    from jobs import exchange_rate_lookup as lookup
    from jobs.config import ExchangeRateSettings

    monkeypatch.setattr(
        lookup, "get_exchange_rate_settings", lambda: ExchangeRateSettings(exchange_rate_lookup_enabled=True)
    )
    lookup._failed_at.clear()

    async def fake_fetch(base_url, currencies, start, end):
        return {"INR": {start: Decimal("80")}, "GBP": {start: Decimal("0.8")}}

    monkeypatch.setattr(lookup, "_fetch_series", fake_fetch)

    today = date.today()
    await _account_with_balances(
        client, auth_headers, "Assets:Bank:Savings", "INR", [(today - timedelta(days=10), "8000")]
    )
    response = await client.get(
        f"/api/networth-history?currency=GBP&start_date={(today - timedelta(days=30)).isoformat()}",
        headers=auth_headers,
    )

    assert response.status_code == 200
    body = response.json()
    assert body["accounts_with_missing_rates"] == []
    assert body["data"][-1]["net_worth"] == pytest.approx(80.0)
