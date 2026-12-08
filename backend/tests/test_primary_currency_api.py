import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app import app
from auth_utils import create_user_token
from database.models import User
from database.session import get_session

URL = "/auth/primary-currency"


@pytest_asyncio.fixture
async def member(session: AsyncSession) -> User:
    user = User(email="currency-test@example.com", username="currency_test_user")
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


def headers(member: User) -> dict:
    return {"Authorization": f"Bearer {create_user_token(member)}"}


@pytest.mark.asyncio
async def test_requires_sign_in(client):
    response = await client.put(URL, json={"currency": "EUR"})
    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_changes_primary_currency(client, member):
    response = await client.put(URL, json={"currency": "eur"}, headers=headers(member))
    assert response.status_code == 200
    assert response.json()["primary_currency"] == "EUR"
    me = await client.get("/auth/me", headers=headers(member))
    assert me.json()["primary_currency"] == "EUR"


@pytest.mark.asyncio
async def test_rejects_unsupported_currency(client, member):
    response = await client.put(URL, json={"currency": "XYZ"}, headers=headers(member))
    assert response.status_code == 422
    me = await client.get("/auth/me", headers=headers(member))
    assert me.json()["primary_currency"] == "USD"
