from datetime import date, timedelta

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app import app
from auth_utils import create_access_token
from database.models import User
from database.session import get_session
from fire_health.fund_types import FUND_CATEGORIES
from tests.conftest import grant_net_worth_consent


@pytest_asyncio.fixture
async def test_user(session: AsyncSession) -> User:
    user = User(email="dashboard-test@example.com", username="dashboard_test_user")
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


async def _account(client: AsyncClient, headers: dict, name: str, balances: list[tuple[date, str]]) -> str:
    response = await client.post("/api/accounts", headers=headers, json={"name": name, "currency": "INR"})
    assert response.status_code == 200
    account_id = response.json()["id"]
    for on, amount in balances:
        response = await client.post(
            f"/api/accounts/{account_id}/balance",
            headers=headers,
            json={"amount": amount, "currency": "INR", "date": on.isoformat()},
        )
        assert response.status_code == 200
    return account_id


async def _listed(client: AsyncClient, headers: dict) -> dict[str, dict]:
    response = await client.get("/api/accounts?display_currency=INR", headers=headers)
    assert response.status_code == 200
    return {item["name"].split(":")[-1]: item for item in response.json()}


def _mix(item: dict) -> dict[str, float] | None:
    return None if item["asset_mix"] is None else {k: float(v) for k, v in item["asset_mix"].items()}


@pytest.mark.asyncio
class TestAccountsAssetMix:
    async def test_each_account_carries_its_asset_type(self, client: AsyncClient, auth_headers: dict):
        today = date.today()
        names = [
            "Assets:Investment:MutualFund:Sample AMC:F1:Sample Flexi Cap Fund",
            "Assets:Investment:MutualFund:Sample AMC:F2:Sample Aggressive Hybrid Fund",
            "Assets:Bank:Sample Bank:0001",
            "Assets:Retirement:EPF:Sample Employer",
            "Assets:vehicle:Car",
            "Assets:Investment:MutualFund:Sample AMC:F3:Sample Opportunities Fund",
            "Liabilities:Loan:Home",
        ]
        for name in names:
            await _account(client, auth_headers, name, [(today, "1000")])

        listed = await _listed(client, auth_headers)

        assert _mix(listed["Sample Flexi Cap Fund"]) == {"in": 1.0}
        assert _mix(listed["Sample Aggressive Hybrid Fund"]) == {"in": 0.75, "debt": 0.25}
        assert _mix(listed["0001"]) == {"cash": 1.0}
        assert _mix(listed["Sample Employer"]) == {"ret": 1.0}
        assert _mix(listed["Car"]) == {"other": 1.0}
        assert _mix(listed["Sample Opportunities Fund"]) == {"unknown": 1.0}
        assert _mix(listed["Home"]) is None

    async def test_eps_counts_as_retirement(self, client: AsyncClient, auth_headers: dict):
        await _account(client, auth_headers, "Assets:Retirement:EPS:Pension", [(date.today(), "500")])

        listed = await _listed(client, auth_headers)

        assert _mix(listed["Pension"]) == {"ret": 1.0}

    async def test_a_picked_fund_type_replaces_unknown(self, client: AsyncClient, auth_headers: dict):
        account_id = await _account(
            client,
            auth_headers,
            "Assets:Investment:MutualFund:Sample AMC:F9:Sample Opportunities Fund",
            [(date.today(), "1000")],
        )

        picked = await client.put(
            f"/api/fire-health/holdings/{account_id}/fund-category",
            headers=auth_headers,
            json={"category": "Debt"},
        )
        assert picked.status_code == 200

        listed = await _listed(client, auth_headers)
        assert _mix(listed["Sample Opportunities Fund"]) == {"debt": 1.0}


@pytest.mark.asyncio
class TestAccountsBalanceDate:
    async def test_reports_the_date_of_the_latest_balance(self, client: AsyncClient, auth_headers: dict):
        today = date.today()
        await _account(
            client,
            auth_headers,
            "Assets:Bank:Sample Bank:0002",
            [(today - timedelta(days=200), "100"), (today - timedelta(days=120), "150")],
        )
        await _account(client, auth_headers, "Assets:cash:Wallet", [])

        listed = await _listed(client, auth_headers)

        assert listed["0002"]["balance_date"] == (today - timedelta(days=120)).isoformat()
        assert listed["Wallet"]["balance_date"] is None


@pytest.mark.asyncio
class TestFundCategories:
    async def test_requires_authentication(self, client: AsyncClient):
        response = await client.get("/api/fund-categories")

        assert response.status_code == 401

    async def test_lists_the_fund_types_a_user_can_pick(self, client: AsyncClient, auth_headers: dict):
        response = await client.get("/api/fund-categories", headers=auth_headers)

        assert response.status_code == 200
        assert response.json() == FUND_CATEGORIES


@pytest.mark.asyncio
class TestManualCategories:
    @pytest.mark.parametrize(
        "name,expected",
        [
            ("Assets:Mutual funds:Sample Flexi Cap", {"in": 1.0}),
            ("Assets:Mutual funds:Sample Mystery Opportunities", {"unknown": 1.0}),
            ("Assets:Stocks:Sample demat", {"in": 1.0}),
            ("Assets:US stocks:Sample broker", {"intl": 1.0}),
            ("Assets:Fixed deposits:Sample FD", {"debt": 1.0}),
            ("Assets:EPF:Sample passbook", {"ret": 1.0}),
            ("Assets:Gold:Sample jewellery", {"gold": 1.0}),
            ("Assets:Property:Sample flat", {"re": 1.0}),
            ("Assets:Collectibles:Sample watch", {"other": 1.0}),
        ],
    )
    async def test_a_typed_category_is_read_by_its_words(
        self, client: AsyncClient, auth_headers: dict, name: str, expected: dict
    ):
        await _account(client, auth_headers, name, [(date.today(), "1000")])

        listed = await _listed(client, auth_headers)

        assert _mix(listed[name.split(":")[-1]]) == expected
