from datetime import datetime, timedelta, timezone

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from jose import jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app import app
from app_config import get_app_settings
from auth_utils import create_access_token, decode_token
from database.models import User
from database.session import get_session

URL = "/auth/refresh"


@pytest_asyncio.fixture
async def member(session: AsyncSession) -> User:
    user = User(email="refresh-test@example.com", username="refresh_test_user")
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


def token_for(member: User, **extra) -> str:
    claims = {"sub": member.id, "username": member.username, "email": member.email, **extra}
    return create_access_token(data=claims)


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def claims_of(token: str) -> dict:
    settings = get_app_settings()
    return jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])


def seconds_ago(seconds: int) -> int:
    return int((datetime.now(timezone.utc) - timedelta(seconds=seconds)).timestamp())


async def test_new_tokens_record_when_the_session_began(member):
    before = int(datetime.now(timezone.utc).timestamp())

    claims = claims_of(token_for(member))

    assert before <= claims["auth_time"] <= before + 5


async def test_refresh_issues_a_new_token_that_keeps_the_session_start(client, member):
    original_start = seconds_ago(3 * 86400)
    old = token_for(member, auth_time=original_start)

    response = await client.post(URL, headers=bearer(old))

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    claims = claims_of(body["access_token"])
    assert claims["auth_time"] == original_start
    assert claims["sub"] == member.id
    assert decode_token(body["access_token"]).user_id == member.id
    me = await client.get("/auth/me", headers=bearer(body["access_token"]))
    assert me.status_code == 200


async def test_refreshed_token_gets_a_fresh_expiry(client, member):
    short = create_access_token(
        data={"sub": member.id, "username": member.username, "email": member.email},
        expires_delta=timedelta(minutes=2),
    )

    response = await client.post(URL, headers=bearer(short))

    refreshed = claims_of(response.json()["access_token"])
    assert refreshed["exp"] - claims_of(short)["exp"] > 20 * 60


async def test_session_older_than_the_maximum_cannot_be_refreshed(client, member):
    days = get_app_settings().session_max_days
    old = token_for(member, auth_time=seconds_ago(days * 86400 + 60))

    response = await client.post(URL, headers=bearer(old))

    assert response.status_code == 401
    assert "Session expired" in response.json()["detail"]


async def test_token_without_a_session_start_is_refreshed_and_stamped(client, member):
    settings = get_app_settings()
    legacy = jwt.encode(
        {
            "sub": member.id,
            "username": member.username,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        settings.secret_key,
        algorithm=settings.algorithm,
    )

    response = await client.post(URL, headers=bearer(legacy))

    assert response.status_code == 200
    assert "auth_time" in claims_of(response.json()["access_token"])


async def test_expired_token_cannot_be_refreshed(client, member):
    expired = create_access_token(
        data={"sub": member.id, "username": member.username}, expires_delta=timedelta(minutes=-1)
    )

    assert (await client.post(URL, headers=bearer(expired))).status_code == 401


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer not-a-token"}])
async def test_refresh_requires_a_valid_token(client, headers):
    assert (await client.post(URL, headers=headers)).status_code in (401, 403)


async def test_refresh_for_a_deleted_user_is_refused(client, session, member):
    token = token_for(member)
    await session.delete(member)
    await session.flush()

    assert (await client.post(URL, headers=bearer(token))).status_code == 401
