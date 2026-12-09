from datetime import date
from decimal import Decimal

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app import app
from auth_utils import create_access_token
from database.models import Account, AccountType, Balance, User
from database.session import get_session
from fire_health.portfolio import classify
from tests.conftest import grant_net_worth_consent

URL = "/api/fire-health/portfolio"


class TestClassify:
    @pytest.mark.parametrize(
        "name",
        ["Assets:Bank:Sample Bank:0001", "Assets:cash:Wallet", "Assets:savings:Sample Savings"],
    )
    def test_bank_and_savings_accounts_are_cash(self, name):
        assert classify(name, "Assets").kind == "cash"

    @pytest.mark.parametrize("name", ["Liabilities:Loan:Sample Bank:0002", "Liabilities:credit_card:Card"])
    def test_every_liability_is_a_loan(self, name):
        assert classify(name, "Liabilities").kind == "loan"

    def test_a_mutual_fund_gets_its_type_from_its_name(self):
        found = classify("Assets:Investment:MutualFund:Sample AMC:F1:Sample AMC Liquid Fund", "Assets")

        assert (found.kind, found.parts, found.fund_category) == ("investment", {"debt": Decimal("1")}, "Debt")

    def test_a_hybrid_fund_is_split_into_stocks_and_debt(self):
        found = classify("Assets:Investment:MutualFund:Sample AMC:F2:Sample AMC Aggressive Hybrid Fund", "Assets")

        assert found.parts == {"in": Decimal("0.75"), "debt": Decimal("0.25")}

    def test_a_fund_with_no_category_word_asks_the_user(self):
        found = classify("Assets:Investment:MutualFund:Sample AMC:F3:Sample AMC Retirement Fund", "Assets")

        assert found.needs_type is True
        assert found.parts == {}

    def test_the_users_choice_wins_over_the_name(self):
        found = classify(
            "Assets:Investment:MutualFund:Sample AMC:F3:Sample AMC Retirement Fund",
            "Assets",
            {"fund_category": "Balanced"},
        )

        assert (found.needs_type, found.fund_category) == (False, "Balanced")

    def test_an_unknown_saved_choice_falls_back_to_the_name(self):
        found = classify("Assets:Investment:MutualFund:A:F4:Sample AMC Gilt Fund", "Assets", {"fund_category": "Nope"})

        assert found.fund_category == "Debt"

    @pytest.mark.parametrize(
        "name, parts, listed",
        [
            ("Assets:Investment:Equity:India:INE000000001:Sample Ltd", {"in": Decimal("1")}, False),
            ("Assets:Investment:Equity:US:ACC1", {"intl": Decimal("1")}, False),
            ("Assets:Investment:REIT:INE000000002:Sample REIT", {"re": Decimal("1")}, True),
            ("Assets:Investment:InvIT:INE000000003:Sample InvIT", {"re": Decimal("1")}, True),
            ("Assets:Investment:SGB:SGB1", {"gold": Decimal("1")}, False),
            ("Assets:Deposit:FD:Sample Bank:0003", {"debt": Decimal("1")}, False),
            ("Assets:Retirement:EPF:EPF1", {"ret": Decimal("1")}, False),
            ("Assets:Retirement:PPF:Sample Bank:0004", {"ret": Decimal("1")}, False),
            ("Assets:real_estate:Flat", {"re": Decimal("1")}, False),
            ("Assets:crypto:Wallet", {"crypto": Decimal("1")}, False),
            ("Assets:other:Painting", {"other": Decimal("1")}, False),
        ],
    )
    def test_account_names_map_to_asset_types(self, name, parts, listed):
        found = classify(name, "Assets")

        assert (found.kind, found.parts, found.listed) == ("investment", parts, listed)

    def test_nps_is_locked_until_60(self):
        assert classify("Assets:Retirement:NPS:PRAN1:Tier I", "Assets").lock_age == 60

    @pytest.mark.parametrize(
        "name",
        ["Assets:Retirement:EPS:EPS1", "Assets:Insurance:ULIP:Sample Insurer:P1", "Assets:vehicle:Car", "Assets:Mystery:X"],
    )
    def test_some_assets_are_shown_but_not_counted(self, name):
        found = classify(name, "Assets")

        assert found.kind == "not_counted"
        assert found.reason

    def test_income_and_expense_accounts_are_not_counted(self):
        assert classify("Expenses:Food", "Expenses").kind == "not_counted"


async def _account(session: AsyncSession, user: User, name: str, amount: str, currency: str = "INR", **kw) -> Account:
    kind = AccountType.LIABILITIES if name.startswith("Liabilities") else AccountType.ASSETS
    account = Account(user_id=user.id, name=name, account_type=kind, currency=currency, open_date=date(2024, 1, 1), **kw)
    session.add(account)
    await session.flush()
    session.add(Balance(account_id=account.id, date=date(2026, 6, 30), amount=Decimal(amount), currency=currency))
    await session.flush()
    return account


async def _user(session: AsyncSession, name: str, consent: bool = True) -> User:
    user = User(email=f"{name}@example.com", username=name)
    session.add(user)
    await session.flush()
    if consent:
        await grant_net_worth_consent(session, user)
    return user


def _headers(user: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token(data={'sub': user.id, 'username': user.username})}"}


@pytest_asyncio.fixture
async def client(session: AsyncSession):
    async def override_get_session():
        yield session

    app.dependency_overrides[get_session] = override_get_session
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.mark.asyncio
class TestPortfolioApi:
    async def test_requires_authentication(self, client: AsyncClient):
        assert (await client.get(URL)).status_code in (401, 403)

    async def test_groups_accounts_by_what_they_do(self, client: AsyncClient, session: AsyncSession):
        user = await _user(session, "fh_portfolio")
        await _account(session, user, "Assets:Bank:Sample Bank:0001", "300000")
        await _account(session, user, "Liabilities:Loan:Sample Bank:0002", "-500000")
        await _account(session, user, "Assets:Investment:MutualFund:Sample AMC:F1:Sample AMC Flexi Cap Fund", "1000000")
        await _account(session, user, "Assets:Investment:MutualFund:Sample AMC:F2:Sample AMC Retirement Fund", "50000")
        await _account(session, user, "Assets:Retirement:EPS:EPS1", "80000")
        await _account(session, user, "Assets:Investment:Equity:US:ACC1", "1000", currency="USD")

        response = await client.get(URL, headers=_headers(user))

        assert response.status_code == 200
        body = response.json()
        assert [(c["label"], c["value"]) for c in body["cash"]] == [("0001", "300000.00")]
        assert [l["value"] for l in body["loans"]] == ["500000.00"]
        assert [(n["label"], n["reason"] != "") for n in body["not_counted"]] == [("EPS1", True)]
        funds = {i["label"]: i for i in body["investments"]}
        assert funds["Sample AMC Flexi Cap Fund"]["parts"] == {"in": "1"}
        assert funds["Sample AMC Flexi Cap Fund"]["as_of"] == "2026-06-30"
        assert funds["Sample AMC Retirement Fund"]["needs_type"] is True
        assert body["excluded_count"] == 1
        assert "Balanced" in body["fund_categories"]

    async def test_only_shows_the_signed_in_users_accounts(self, client: AsyncClient, session: AsyncSession):
        owner = await _user(session, "fh_owner")
        other = await _user(session, "fh_other")
        await _account(session, owner, "Assets:Bank:Sample Bank:0009", "1000")

        response = await client.get(URL, headers=_headers(other))

        assert response.json()["cash"] == []


@pytest.mark.asyncio
class TestFundCategoryApi:
    async def test_saving_a_type_changes_how_the_fund_counts(self, client: AsyncClient, session: AsyncSession):
        user = await _user(session, "fh_tagger")
        fund = await _account(session, user, "Assets:Investment:MutualFund:A:F1:Sample AMC Retirement Fund", "50000")

        response = await client.put(
            f"/api/fire-health/holdings/{fund.id}/fund-category", headers=_headers(user), json={"category": "Balanced"}
        )

        assert response.status_code == 200
        portfolio = (await client.get(URL, headers=_headers(user))).json()
        saved = portfolio["investments"][0]
        assert (saved["needs_type"], saved["fund_category"], saved["parts"]) == (
            False,
            "Balanced",
            {"in": "0.50", "debt": "0.50"},
        )

    async def test_an_unknown_type_is_rejected(self, client: AsyncClient, session: AsyncSession):
        user = await _user(session, "fh_bad_type")
        fund = await _account(session, user, "Assets:Investment:MutualFund:A:F1:Sample AMC Retirement Fund", "1")

        response = await client.put(
            f"/api/fire-health/holdings/{fund.id}/fund-category", headers=_headers(user), json={"category": "Lottery"}
        )

        assert response.status_code == 422

    async def test_another_users_fund_cannot_be_changed(self, client: AsyncClient, session: AsyncSession):
        owner = await _user(session, "fh_fund_owner")
        intruder = await _user(session, "fh_intruder")
        fund = await _account(session, owner, "Assets:Investment:MutualFund:A:F1:Sample AMC Retirement Fund", "1")

        response = await client.put(
            f"/api/fire-health/holdings/{fund.id}/fund-category", headers=_headers(intruder), json={"category": "Debt"}
        )

        assert response.status_code == 404

    async def test_a_malformed_id_is_not_found(self, client: AsyncClient, session: AsyncSession):
        user = await _user(session, "fh_bad_id")

        response = await client.put(
            "/api/fire-health/holdings/not-a-uuid/fund-category", headers=_headers(user), json={"category": "Debt"}
        )

        assert response.status_code == 404

    async def test_needs_net_worth_consent(self, client: AsyncClient, session: AsyncSession):
        user = await _user(session, "fh_no_consent", consent=False)
        fund = await _account(session, user, "Assets:Investment:MutualFund:A:F1:Sample AMC Retirement Fund", "1")

        response = await client.put(
            f"/api/fire-health/holdings/{fund.id}/fund-category", headers=_headers(user), json={"category": "Debt"}
        )

        assert response.status_code == 403
        assert response.json()["detail"] == "consent_required"
