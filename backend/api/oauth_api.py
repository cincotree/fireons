import secrets
from datetime import datetime, timedelta, timezone
from typing import AsyncIterator, Optional
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import RedirectResponse
from jose import JWTError, jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

import analytics
import oauth_providers
from app_config import AppSettings, get_app_settings
from auth_utils import create_user_token
from database.models import OAuthIdentity, User
from database.session import get_session
from oauth_providers import OAuthError, OAuthProfile
from usernames import generate_available_username

router = APIRouter(prefix="/auth", tags=["oauth"])

STATE_MINUTES = 10
NONCE_COOKIE = "oauth_nonce"
STATE_TYPE = "oauth_state"


async def get_oauth_http_client() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(timeout=15.0) as client:
        yield client


def _require_provider(provider: str, settings: AppSettings) -> None:
    if provider not in oauth_providers.PROVIDERS or not oauth_providers.is_enabled(provider, settings):
        raise HTTPException(status_code=404, detail="Unknown or disabled sign-in provider")


def _sign_state(settings: AppSettings, provider: str, nonce: str, campaign: dict[str, str]) -> str:
    claims = {
        "typ": STATE_TYPE,
        "provider": provider,
        "nonce": nonce,
        "campaign": campaign,
        "exp": datetime.now(timezone.utc) + timedelta(minutes=STATE_MINUTES),
    }
    return jwt.encode(claims, settings.secret_key, algorithm=settings.algorithm)


def _read_state(settings: AppSettings, state: Optional[str]) -> Optional[dict]:
    if not state:
        return None
    try:
        claims = jwt.decode(state, settings.secret_key, algorithms=[settings.algorithm])
    except JWTError:
        return None
    return claims if claims.get("typ") == STATE_TYPE else None


def _failure(settings: AppSettings, code: str) -> RedirectResponse:
    response = RedirectResponse(f"{settings.frontend_url.rstrip('/')}/login/?error={quote(code)}", status_code=302)
    response.delete_cookie(NONCE_COOKIE, path="/")
    return response


def _success(settings: AppSettings, user: User) -> RedirectResponse:
    token = create_user_token(user)
    response = RedirectResponse(f"{settings.frontend_url.rstrip('/')}/auth/callback/#token={token}", status_code=302)
    response.delete_cookie(NONCE_COOKIE, path="/")
    return response


@router.get("/providers")
async def list_providers(settings: AppSettings = Depends(get_app_settings)) -> dict[str, bool]:
    return {name: oauth_providers.is_enabled(name, settings) for name in oauth_providers.PROVIDERS}


@router.get("/{provider}/login")
async def start_login(
    provider: str,
    utm_source: Optional[str] = None,
    utm_medium: Optional[str] = None,
    utm_campaign: Optional[str] = None,
    ref: Optional[str] = None,
    settings: AppSettings = Depends(get_app_settings),
):
    _require_provider(provider, settings)
    nonce = secrets.token_urlsafe(24)
    campaign = analytics.clean_campaign(
        {"utm_source": utm_source, "utm_medium": utm_medium, "utm_campaign": utm_campaign, "ref": ref}
    )
    state = _sign_state(settings, provider, nonce, campaign)
    response = RedirectResponse(oauth_providers.authorize_url(provider, settings, state), status_code=302)
    response.set_cookie(
        NONCE_COOKIE,
        nonce,
        max_age=STATE_MINUTES * 60,
        httponly=True,
        samesite="lax",
        secure=settings.oauth_redirect_base_url.startswith("https://"),
        path="/",
    )
    return response


async def _resolve_user(session: AsyncSession, profile: OAuthProfile) -> tuple[User, bool] | str:
    identity = await session.scalar(
        select(OAuthIdentity).where(
            OAuthIdentity.provider == profile.provider, OAuthIdentity.provider_user_id == profile.subject
        )
    )
    if identity is not None:
        return await session.get(User, identity.user_id), False

    trusted_email = profile.email if profile.email and profile.email_verified else None
    if profile.email:
        existing = await session.scalar(select(User).where(User.email == profile.email))
        if existing is not None:
            if trusted_email is None:
                return "email_unverified"
            session.add(OAuthIdentity(user_id=existing.id, provider=profile.provider, provider_user_id=profile.subject))
            await session.commit()
            return existing, False

    user = User(
        email=trusted_email,
        username=await generate_available_username(session),
        full_name=profile.name,
        primary_currency="USD",
    )
    session.add(user)
    await session.flush()
    session.add(OAuthIdentity(user_id=user.id, provider=profile.provider, provider_user_id=profile.subject))
    await session.commit()
    return user, True


@router.get("/{provider}/callback")
async def finish_login(
    provider: str,
    request: Request,
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
    session: AsyncSession = Depends(get_session),
    settings: AppSettings = Depends(get_app_settings),
    http_client: httpx.AsyncClient = Depends(get_oauth_http_client),
):
    _require_provider(provider, settings)
    claims = _read_state(settings, state)
    cookie_nonce = request.cookies.get(NONCE_COOKIE)
    if (
        claims is None
        or claims.get("provider") != provider
        or not cookie_nonce
        or not secrets.compare_digest(str(claims.get("nonce", "")), cookie_nonce)
    ):
        await analytics.capture("login_failed", {"provider": provider, "reason": "state_invalid"}, request)
        return _failure(settings, "state_invalid")
    if error or not code:
        await analytics.capture("login_failed", {"provider": provider, "reason": "provider_denied"}, request)
        return _failure(settings, "provider_denied")
    try:
        profile = await oauth_providers.fetch_profile(provider, settings, code, http_client)
    except OAuthError:
        await analytics.capture("login_failed", {"provider": provider, "reason": "provider_failed"}, request)
        return _failure(settings, "provider_failed")
    try:
        outcome = await _resolve_user(session, profile)
    except IntegrityError:
        await session.rollback()
        await analytics.capture("login_failed", {"provider": provider, "reason": "provider_failed"}, request)
        return _failure(settings, "provider_failed")
    if isinstance(outcome, str):
        await analytics.capture("login_failed", {"provider": provider, "reason": outcome}, request)
        return _failure(settings, outcome)
    user, created = outcome
    if created:
        campaign = analytics.clean_campaign(claims.get("campaign") or {})
        await analytics.capture("sign_up", {"provider": provider, **campaign}, request)
    else:
        await analytics.capture("login", {"provider": provider}, request)
    return _success(settings, user)
