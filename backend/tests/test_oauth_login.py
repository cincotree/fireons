from urllib.parse import parse_qs, urlparse

import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from jose import jwt
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

import oauth_providers
from api.oauth_api import get_oauth_http_client
from app import app
from app_config import AppSettings, get_app_settings
from usernames import is_valid_username
from database.models import OAuthIdentity, User
from database.session import get_session

SECRET = get_app_settings().secret_key
FRONTEND = "http://localhost:3000"


def settings_for(**overrides) -> AppSettings:
    values = dict(
        secret_key=SECRET,
        frontend_url=FRONTEND,
        oauth_redirect_base_url="http://localhost:8000",
        google_oauth_client_id="google-client",
        google_oauth_client_secret="google-secret",
        reddit_oauth_client_id="reddit-client",
        reddit_oauth_client_secret="reddit-secret",
    )
    values.update(overrides)
    return AppSettings(_env_file=None, **values)


class Provider:
    def __init__(self):
        self.google_info = {"sub": "g-1", "email": "Pat@Example.com", "email_verified": True, "name": "Pat Doe"}
        self.reddit_info = {"id": "r-1", "name": "Pat_On_Reddit"}
        self.token_status = 200
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        url = str(request.url)
        if url.startswith("https://oauth2.googleapis.com/token"):
            return httpx.Response(self.token_status, json={"access_token": "g-access"})
        if url.startswith("https://openidconnect.googleapis.com/v1/userinfo"):
            return httpx.Response(200, json=self.google_info)
        if url.startswith("https://www.reddit.com/api/v1/access_token"):
            return httpx.Response(self.token_status, json={"access_token": "r-access"})
        if url.startswith("https://oauth.reddit.com/api/v1/me"):
            return httpx.Response(200, json=self.reddit_info)
        return httpx.Response(404)


@pytest.fixture
def provider():
    return Provider()


@pytest_asyncio.fixture
async def client(session: AsyncSession, provider: Provider):
    async def override_get_session():
        yield session

    async def override_http_client():
        async with httpx.AsyncClient(transport=httpx.MockTransport(provider.handler)) as http:
            yield http

    app.dependency_overrides[get_session] = override_get_session
    app.dependency_overrides[get_app_settings] = lambda: settings_for()
    app.dependency_overrides[get_oauth_http_client] = override_http_client
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


async def begin(client, name, **params):
    response = await client.get(f"/auth/{name}/login", params=params, follow_redirects=False)
    assert response.status_code == 302
    query = parse_qs(urlparse(response.headers["location"]).query)
    return response, query["state"][0]


async def finish(client, name, state, **params):
    return await client.get(
        f"/auth/{name}/callback", params={"code": "the-code", "state": state, **params}, follow_redirects=False
    )


def landing(response):
    location = response.headers["location"]
    assert location.startswith(f"{FRONTEND}/auth/callback/#token=")
    return jwt.decode(location.split("#token=")[1], SECRET, algorithms=["HS256"])


def failure_code(response):
    location = response.headers["location"]
    assert location.startswith(f"{FRONTEND}/login/?error=")
    return location.split("error=")[1]


@pytest.mark.asyncio
async def test_providers_report_which_sign_ins_are_configured(client):
    assert (await client.get("/auth/providers")).json() == {"google": True, "reddit": True}

    app.dependency_overrides[get_app_settings] = lambda: settings_for(reddit_oauth_client_secret="")
    assert (await client.get("/auth/providers")).json() == {"google": True, "reddit": False}


@pytest.mark.asyncio
async def test_login_redirects_to_google_without_leaking_the_secret(client):
    response, state = await begin(client, "google")

    location = response.headers["location"]
    parsed = urlparse(location)
    query = parse_qs(parsed.query)
    assert parsed.netloc == "accounts.google.com"
    assert query["client_id"] == ["google-client"]
    assert query["redirect_uri"] == ["http://localhost:8000/auth/google/callback"]
    assert query["scope"] == ["openid email profile"]
    assert "google-secret" not in location
    assert "oauth_nonce=" in response.headers["set-cookie"]
    assert "HttpOnly" in response.headers["set-cookie"]
    assert state


@pytest.mark.asyncio
async def test_login_redirects_to_reddit_asking_only_for_identity(client):
    response, _ = await begin(client, "reddit")

    parsed = urlparse(response.headers["location"])
    query = parse_qs(parsed.query)
    assert parsed.netloc == "www.reddit.com"
    assert query["scope"] == ["identity"]
    assert query["duration"] == ["temporary"]
    assert "reddit-secret" not in response.headers["location"]


@pytest.mark.asyncio
@pytest.mark.parametrize("name", ["facebook", "github", "..%2Fgoogle"])
async def test_unknown_provider_is_not_found(client, name):
    assert (await client.get(f"/auth/{name}/login", follow_redirects=False)).status_code == 404
    assert (await client.get(f"/auth/{name}/callback", follow_redirects=False)).status_code == 404


@pytest.mark.asyncio
async def test_unconfigured_provider_is_not_found(client):
    app.dependency_overrides[get_app_settings] = lambda: settings_for(google_oauth_client_id="")

    assert (await client.get("/auth/google/login", follow_redirects=False)).status_code == 404


@pytest.mark.asyncio
async def test_google_sign_in_creates_a_user_and_returns_a_token(client, session):
    _, state = await begin(client, "google")

    response = await finish(client, "google", state)

    claims = landing(response)
    user = await session.scalar(select(User).where(User.id == claims["sub"]))
    assert user.email == "pat@example.com"
    assert user.full_name == "Pat Doe"
    assert is_valid_username(user.username)
    assert "pat" not in user.username.lower()
    identity = await session.scalar(select(OAuthIdentity).where(OAuthIdentity.user_id == user.id))
    assert (identity.provider, identity.provider_user_id) == ("google", "g-1")


@pytest.mark.asyncio
async def test_signing_in_again_reuses_the_same_user(client, session):
    _, first_state = await begin(client, "google")
    first = landing(await finish(client, "google", first_state))
    _, second_state = await begin(client, "google")
    second = landing(await finish(client, "google", second_state))

    assert first["sub"] == second["sub"]
    assert await session.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.asyncio
async def test_google_links_to_an_existing_account_with_the_same_verified_email(client, session):
    existing = User(email="pat@example.com", username="pat_original")
    session.add(existing)
    await session.flush()
    _, state = await begin(client, "google")

    claims = landing(await finish(client, "google", state))

    assert claims["sub"] == existing.id
    assert await session.scalar(select(func.count()).select_from(User)) == 1
    assert await session.scalar(select(func.count()).select_from(OAuthIdentity)) == 1


@pytest.mark.asyncio
async def test_an_unverified_google_email_never_takes_over_an_account(client, session, provider):
    session.add(User(email="pat@example.com", username="pat_original"))
    await session.flush()
    provider.google_info["email_verified"] = False
    _, state = await begin(client, "google")

    response = await finish(client, "google", state)

    assert failure_code(response) == "email_unverified"
    assert await session.scalar(select(func.count()).select_from(OAuthIdentity)) == 0


@pytest.mark.asyncio
async def test_reddit_sign_in_creates_a_user_without_an_email(client, session):
    _, state = await begin(client, "reddit")

    claims = landing(await finish(client, "reddit", state))

    user = await session.scalar(select(User).where(User.id == claims["sub"]))
    assert user.email is None
    assert is_valid_username(user.username)
    assert "pat" not in user.username.lower()
    assert claims["email"] is None


@pytest.mark.asyncio
async def test_a_returning_user_keeps_a_changed_username(client, session):
    _, state = await begin(client, "google")
    first = landing(await finish(client, "google", state))
    user = await session.scalar(select(User).where(User.id == first["sub"]))
    user.username = "Chosen_One"
    await session.flush()
    _, state = await begin(client, "google")

    second = landing(await finish(client, "google", state))

    assert second["sub"] == first["sub"]
    assert second["username"] == "Chosen_One"


@pytest.mark.asyncio
async def test_the_token_works_for_me_even_without_an_email(client):
    _, state = await begin(client, "reddit")
    token = landing_token(await finish(client, "reddit", state))

    me = await client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})

    assert me.status_code == 200
    assert is_valid_username(me.json()["username"])
    assert me.json()["email"] is None


def landing_token(response):
    landing(response)
    return response.headers["location"].split("#token=")[1]


@pytest.mark.asyncio
async def test_callback_without_the_matching_cookie_is_rejected(client, session):
    _, state = await begin(client, "google")
    client.cookies.clear()

    response = await finish(client, "google", state)

    assert failure_code(response) == "state_invalid"
    assert await session.scalar(select(func.count()).select_from(User)) == 0


@pytest.mark.asyncio
@pytest.mark.parametrize("state", ["", "garbage", "a.b.c"])
async def test_callback_with_a_forged_state_is_rejected(client, state):
    await begin(client, "google")

    assert failure_code(await finish(client, "google", state)) == "state_invalid"


@pytest.mark.asyncio
async def test_a_state_issued_for_one_provider_cannot_finish_another(client):
    _, state = await begin(client, "google")

    assert failure_code(await finish(client, "reddit", state)) == "state_invalid"


@pytest.mark.asyncio
async def test_the_user_denying_access_returns_to_login(client):
    _, state = await begin(client, "google")

    response = await client.get(
        "/auth/google/callback", params={"error": "access_denied", "state": state}, follow_redirects=False
    )

    assert failure_code(response) == "provider_denied"


@pytest.mark.asyncio
async def test_a_failing_provider_returns_to_login_without_leaking_details(client, provider):
    provider.token_status = 500
    _, state = await begin(client, "google")

    response = await finish(client, "google", state)

    assert failure_code(response) == "provider_failed"
    assert "google-secret" not in response.headers["location"]


def test_provider_helpers_build_the_expected_redirect_uri():
    settings = settings_for(oauth_redirect_base_url="https://api.example.com/")

    assert oauth_providers.redirect_uri("google", settings) == "https://api.example.com/auth/google/callback"


@pytest.mark.asyncio
async def test_new_users_can_sign_up_without_any_invite_code(client, session):
    _, state = await begin(client, "google")

    landing(await finish(client, "google", state))

    assert await session.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.asyncio
async def test_a_stale_client_sending_an_invite_code_still_signs_up(client, session):
    _, state = await begin(client, "google", invite_code="left-over-code")

    landing(await finish(client, "google", state))

    assert await session.scalar(select(func.count()).select_from(User)) == 1


@pytest.mark.asyncio
async def test_the_registration_info_endpoint_is_gone(client):
    assert (await client.get("/auth/registration")).status_code == 404


@pytest.mark.asyncio
async def test_first_sign_in_records_a_sign_up_with_the_campaign(client, analytics_sent):
    _, state = await begin(
        client, "google", utm_source="Reddit", utm_campaign="fire-india-launch", ref="bad value", extra="x"
    )

    landing(await finish(client, "google", state))

    assert [p["event"] for p in analytics_sent] == ["sign_up"]
    properties = analytics_sent[0]["properties"]
    assert properties["provider"] == "google"
    assert properties["utm_source"] == "reddit"
    assert properties["utm_campaign"] == "fire-india-launch"
    assert "ref" not in properties and "extra" not in properties
    assert "pat@example.com" not in str(analytics_sent).lower()


@pytest.mark.asyncio
async def test_returning_sign_in_records_a_login_without_the_campaign(client, analytics_sent):
    _, state = await begin(client, "google")
    landing(await finish(client, "google", state))
    analytics_sent.clear()

    _, state = await begin(client, "google", utm_source="newsletter")
    landing(await finish(client, "google", state))

    assert [p["event"] for p in analytics_sent] == ["login"]
    assert "utm_source" not in analytics_sent[0]["properties"]


@pytest.mark.asyncio
async def test_failed_sign_ins_record_the_reason(client, analytics_sent):
    response = await client.get("/auth/google/callback", params={"code": "c", "state": "forged"}, follow_redirects=False)
    assert failure_code(response) == "state_invalid"

    _, state = await begin(client, "google")
    denied = await client.get(
        "/auth/google/callback", params={"error": "access_denied", "state": state}, follow_redirects=False
    )
    assert failure_code(denied) == "provider_denied"

    assert [(p["event"], p["properties"]["reason"]) for p in analytics_sent] == [
        ("login_failed", "state_invalid"),
        ("login_failed", "provider_denied"),
    ]


@pytest.mark.asyncio
async def test_sign_in_works_when_analytics_is_unavailable(client, monkeypatch):
    import analytics

    async def explode(host, payload):
        raise RuntimeError("down")

    settings = settings_for(posthog_api_key="phc_test")
    monkeypatch.setattr(analytics, "get_app_settings", lambda: settings)
    monkeypatch.setattr(analytics, "post_event", explode)

    _, state = await begin(client, "google")
    landing(await finish(client, "google", state))


@pytest.mark.asyncio
async def test_sign_in_with_do_not_track_records_nothing(client, analytics_sent):
    _, state = await begin(client, "google", utm_source="reddit")
    response = await client.get(
        "/auth/google/callback",
        params={"code": "the-code", "state": state},
        headers={"Sec-GPC": "1"},
        follow_redirects=False,
    )

    landing(response)
    assert analytics_sent == []
