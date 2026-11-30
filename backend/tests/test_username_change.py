import pytest
from sqlalchemy.exc import IntegrityError
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app import app
from auth_utils import create_user_token
from database.models import User
from database.session import get_session
from usernames import generate_available_username, is_valid_username, random_username


@pytest_asyncio.fixture
async def member(session: AsyncSession) -> User:
    user = User(email="change@example.com", username="SwiftOtter0001")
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


def headers_for(user: User) -> dict:
    token = create_user_token(user)
    return {"Authorization": f"Bearer {token}"}


def test_random_usernames_are_valid():
    for _ in range(200):
        assert is_valid_username(random_username())


@pytest.mark.parametrize("value", ["ab", "a" * 21, "has space", "dash-ed", "emoji✨", "", "a.b.c"])
def test_invalid_usernames_are_rejected(value):
    assert not is_valid_username(value)


@pytest.mark.asyncio
async def test_generated_username_is_not_taken(session, member):
    assert await generate_available_username(session) != member.username


@pytest.mark.asyncio
async def test_suggestion_returns_a_valid_free_name(client, member):
    response = await client.get("/auth/username/suggestion", headers=headers_for(member))
    assert response.status_code == 200
    assert is_valid_username(response.json()["username"])


@pytest.mark.asyncio
async def test_changing_the_username_updates_it(client, member):
    response = await client.put("/auth/username", json={"username": "  Ledger_Fan  "}, headers=headers_for(member))
    assert response.status_code == 200
    assert response.json()["username"] == "Ledger_Fan"
    me = await client.get("/auth/me", headers=headers_for(member))
    assert me.json()["username"] == "Ledger_Fan"


@pytest.mark.asyncio
async def test_the_username_can_be_changed_again_at_any_time(client, member):
    await client.put("/auth/username", json={"username": "First_Pick"}, headers=headers_for(member))
    response = await client.put("/auth/username", json={"username": "Second_Pick"}, headers=headers_for(member))
    assert response.status_code == 200
    assert response.json()["username"] == "Second_Pick"


@pytest.mark.asyncio
async def test_keeping_the_current_username_is_accepted(client, member):
    response = await client.put("/auth/username", json={"username": member.username}, headers=headers_for(member))
    assert response.status_code == 200
    assert response.json()["username"] == member.username


@pytest.mark.asyncio
async def test_changing_only_the_letter_case_of_your_own_username_is_accepted(client, member):
    response = await client.put("/auth/username", json={"username": member.username.lower()}, headers=headers_for(member))
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_taken_username_is_refused_ignoring_case(client, session, member):
    session.add(User(email="other@example.com", username="TakenName"))
    await session.flush()
    response = await client.put("/auth/username", json={"username": "takenname"}, headers=headers_for(member))
    assert response.status_code == 409
    me = await client.get("/auth/me", headers=headers_for(member))
    assert me.json()["username"] == "SwiftOtter0001"


@pytest.mark.asyncio
@pytest.mark.parametrize("value", ["ab", "bad name", "x" * 21, ""])
async def test_invalid_username_is_refused(client, member, value):
    response = await client.put("/auth/username", json={"username": value}, headers=headers_for(member))
    assert response.status_code == 422


@pytest.mark.asyncio
@pytest.mark.parametrize("method,path", [("put", "/auth/username"), ("get", "/auth/username/suggestion")])
async def test_username_endpoints_require_auth(client, method, path):
    kwargs = {"json": {"username": "SomeName"}} if method == "put" else {}
    response = await getattr(client, method)(path, **kwargs)
    assert response.status_code in (401, 403)


@pytest.mark.asyncio
async def test_the_database_refuses_usernames_that_differ_only_by_case(session, member):
    session.add(User(email="clash@example.com", username=member.username.lower()))

    with pytest.raises(IntegrityError):
        await session.flush()
