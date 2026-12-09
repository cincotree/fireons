from contextlib import asynccontextmanager
from datetime import date

import pytest
from sqlalchemy import func, select

from consent import NET_WORTH_PURPOSE
from database.models import Account, Balance, ConsentRecord, User
from scripts import seed_networth_demo as seed


@pytest.fixture(autouse=True)
def shared_session(monkeypatch, session):
    @asynccontextmanager
    async def fake_session_context():
        yield session

    monkeypatch.setattr(seed, "session_context", fake_session_context)


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://postgres:postgres@localhost:5433/fireons_development",
        "postgresql+psycopg://postgres:postgres@127.0.0.1/fireons_development",
        "postgresql+psycopg://postgres:postgres@postgres:5432/fireons_development",
    ],
)
def test_allows_local_databases(url):
    seed.ensure_local_database(url, None)


def test_refuses_a_remote_database():
    with pytest.raises(ValueError, match="database host 'ep-cool-db.neon.tech'"):
        seed.ensure_local_database("postgresql+psycopg://user:pw@ep-cool-db.neon.tech/fireons", None)


def test_refuses_when_app_env_is_set():
    with pytest.raises(ValueError, match="APP_ENV='production'"):
        seed.ensure_local_database("postgresql+psycopg://postgres:postgres@localhost/fireons", "production")


def test_history_starts_months_back_and_ends_on_the_target_today():
    history = seed.balance_history(100, 200, 12, 0, date(2026, 11, 30))

    assert len(history) == 13
    assert history[0][0] < history[-1][0] == date(2026, 11, 30)
    assert history[-1][1] == 200


@pytest.mark.asyncio
async def test_seeds_a_consented_user_with_accounts_and_history(session):
    user = await seed.seed_demo(today=date(2026, 11, 30))

    consent = await session.scalar(select(ConsentRecord).where(ConsentRecord.user_id == user.id))
    assert consent is not None and consent.granted and consent.purpose == NET_WORTH_PURPOSE

    accounts = (await session.scalars(select(Account).where(Account.user_id == user.id))).all()
    assert len(accounts) == len(seed.DEMO_ACCOUNTS)
    assert {a.name.split(":")[0] for a in accounts} == {"Assets", "Liabilities"}

    balance_count = await session.scalar(
        select(func.count()).select_from(Balance).join(Account).where(Account.user_id == user.id)
    )
    assert balance_count == sum(months + 1 for *_, months in seed.DEMO_ACCOUNTS)


@pytest.mark.asyncio
async def test_adds_the_demo_accounts_to_an_existing_user_found_ignoring_case(session):
    user = User(email="seed-existing@example.com", username="LedgerFan")
    session.add(user)
    await session.flush()

    seeded = await seed.seed_demo(today=date(2026, 11, 30), username="ledgerfan")

    assert seeded.id == user.id
    count = await session.scalar(select(func.count()).select_from(Account).where(Account.user_id == user.id))
    assert count == len(seed.DEMO_ACCOUNTS)
    consents = (await session.scalars(select(ConsentRecord).where(ConsentRecord.user_id == user.id))).all()
    assert len(consents) == 1 and consents[0].granted


@pytest.mark.asyncio
async def test_does_not_add_a_second_consent_when_the_user_already_agreed(session):
    user = User(email="seed-consented@example.com", username="AlreadyAgreed")
    session.add(user)
    await session.flush()
    session.add(ConsentRecord(user_id=user.id, purpose=NET_WORTH_PURPOSE, notice_version=seed.NET_WORTH_NOTICE_VERSION, granted=True))
    await session.flush()

    await seed.seed_demo(today=date(2026, 11, 30), username="AlreadyAgreed")

    consents = (await session.scalars(select(ConsentRecord).where(ConsentRecord.user_id == user.id))).all()
    assert len(consents) == 1


@pytest.mark.asyncio
async def test_refuses_an_unknown_username():
    with pytest.raises(ValueError, match="No user named 'nobody_here'"):
        await seed.seed_demo(username="nobody_here")


@pytest.mark.asyncio
async def test_refuses_to_seed_the_same_user_twice(session):
    user = User(email="seed-twice@example.com", username="TwiceSeeded")
    session.add(user)
    await session.flush()
    await seed.seed_demo(today=date(2026, 11, 30), username="TwiceSeeded")

    with pytest.raises(ValueError, match="already has the demo accounts"):
        await seed.seed_demo(today=date(2026, 11, 30), username="TwiceSeeded")

    count = await session.scalar(select(func.count()).select_from(Account).where(Account.user_id == user.id))
    assert count == len(seed.DEMO_ACCOUNTS)
