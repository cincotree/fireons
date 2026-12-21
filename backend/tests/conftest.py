"""
Pytest fixtures for database testing with PostgreSQL.
"""

import asyncio
import os
from datetime import date
from typing import AsyncGenerator

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    create_async_engine,
    async_sessionmaker,
)

os.environ.setdefault("SECRET_KEY", "pytest-secret-key")
os.environ.setdefault("INGESTION_ENABLED", "true")
os.environ.setdefault(
    "DATABASE_URL", "postgresql+psycopg://postgres:postgres@localhost:5432/fireons_development"
)

from database.config import get_settings
from database.models import Base, Account, User
from database.repository import AccountRepository, TransactionRepository

# Test database configuration
_base_url = make_url(get_settings().database_url)
TEST_DB_NAME = "fireons_test"
TEST_DATABASE_URL = _base_url.set(database=TEST_DB_NAME).render_as_string(hide_password=False)
ADMIN_DATABASE_URL = _base_url.set(database="postgres").render_as_string(hide_password=False)


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.get_event_loop_policy().new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="session")
async def setup_test_database():
    """Create test database at session start, drop at session end."""
    admin_engine = create_async_engine(ADMIN_DATABASE_URL, isolation_level="AUTOCOMMIT")

    async with admin_engine.connect() as conn:
        # Drop test database if exists
        await conn.execute(text(f"DROP DATABASE IF EXISTS {TEST_DB_NAME}"))
        # Create fresh test database
        await conn.execute(text(f"CREATE DATABASE {TEST_DB_NAME}"))

    await admin_engine.dispose()

    test_engine = create_async_engine(TEST_DATABASE_URL, isolation_level="AUTOCOMMIT")
    async with test_engine.connect() as conn:
        await conn.execute(text("CREATE EXTENSION IF NOT EXISTS pg_trgm"))
    await test_engine.dispose()

    yield

    # Teardown: drop test database
    admin_engine = create_async_engine(ADMIN_DATABASE_URL, isolation_level="AUTOCOMMIT")

    async with admin_engine.connect() as conn:
        # Terminate existing connections
        await conn.execute(text(f"""
            SELECT pg_terminate_backend(pg_stat_activity.pid)
            FROM pg_stat_activity
            WHERE pg_stat_activity.datname = '{TEST_DB_NAME}'
            AND pid <> pg_backend_pid()
        """))
        await conn.execute(text(f"DROP DATABASE IF EXISTS {TEST_DB_NAME}"))

    await admin_engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def engine(setup_test_database):
    """Create a test database engine."""
    engine = create_async_engine(
        TEST_DATABASE_URL,
        echo=False,
    )

    # Create all tables
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    yield engine

    # Drop all tables after test
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)

    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def session(engine) -> AsyncGenerator[AsyncSession, None]:
    """Create a test database session."""
    async_session_factory = async_sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )

    async with async_session_factory() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture
async def account_repo(session: AsyncSession) -> AccountRepository:
    return AccountRepository(session)


@pytest_asyncio.fixture
async def transaction_repo(session: AsyncSession) -> TransactionRepository:
    return TransactionRepository(session)


@pytest_asyncio.fixture
async def test_user(session: AsyncSession) -> User:
    user = User(
        email="fixture-test@example.com",
        username="fixture_test_user",
    )
    session.add(user)
    await session.flush()
    return user


@pytest_asyncio.fixture
async def sample_accounts(account_repo: AccountRepository, test_user: User) -> dict[str, Account]:
    accounts = {}

    account_data = [
        ("Assets:Bank:Checking", "USD", "Main checking account"),
        ("Assets:Bank:Savings", "USD", "Savings account"),
        ("Liabilities:CreditCard:Visa", "USD", "Visa credit card"),
        ("Expenses:Food:Groceries", "USD", "Grocery expenses"),
        ("Expenses:Food:Restaurant", "USD", "Restaurant expenses"),
        ("Expenses:Transport", "USD", "Transportation"),
        ("Income:Salary", "USD", "Monthly salary"),
        ("Equity:OpeningBalance", "USD", "Opening balances"),
    ]

    for name, currency, description in account_data:
        account = await account_repo.create(
            name=name,
            open_date=date(2024, 1, 1),
            currency=currency,
            description=description,
            user_id=test_user.id,
        )
        key = name.split(":")[-1]
        accounts[key] = account

    return accounts


async def grant_net_worth_consent(session: AsyncSession, user: User) -> None:
    from consent import NET_WORTH_NOTICE_VERSION, NET_WORTH_PURPOSE
    from database.models import ConsentRecord

    session.add(
        ConsentRecord(
            user_id=user.id,
            purpose=NET_WORTH_PURPOSE,
            notice_version=NET_WORTH_NOTICE_VERSION,
            granted=True,
        )
    )
    await session.flush()


@pytest.fixture(autouse=True)
def no_live_exchange_rate_lookup(monkeypatch):
    from jobs import exchange_rate_lookup
    from jobs.config import ExchangeRateSettings

    monkeypatch.setattr(
        exchange_rate_lookup,
        "get_exchange_rate_settings",
        lambda: ExchangeRateSettings(exchange_rate_lookup_enabled=False),
    )


@pytest.fixture
def analytics_sent(monkeypatch):
    import analytics
    from app_config import AppSettings

    sent: list[dict] = []

    async def record(host: str, payload: dict) -> None:
        sent.append(payload)

    settings = AppSettings(_env_file=None, secret_key="x", posthog_api_key="phc_test")
    monkeypatch.setattr(analytics, "get_app_settings", lambda: settings)
    monkeypatch.setattr(analytics, "post_event", record)
    return sent
