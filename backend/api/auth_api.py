from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr
from sqlalchemy.exc import IntegrityError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app_config import get_app_settings
from auth_utils import Token, TokenData, create_user_token, decode_token
from database.models import User
from database.session import get_session
from jobs.exchange_rate_lookup import SUPPORTED_CURRENCIES
from usernames import generate_available_username, is_valid_username, username_taken

router = APIRouter(prefix="/auth", tags=["authentication"])
security = HTTPBearer()


class UserResponse(BaseModel):
    id: str
    email: Optional[EmailStr] = None
    username: str
    full_name: Optional[str] = None
    location: Optional[str] = None
    primary_currency: str = "USD"

    class Config:
        from_attributes = True


def get_token_data(credentials: HTTPAuthorizationCredentials = Depends(security)) -> TokenData:
    token_data = decode_token(credentials.credentials)
    if token_data is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return token_data


async def get_current_user(
    token_data: TokenData = Depends(get_token_data),
    session: AsyncSession = Depends(get_session)
) -> User:
    result = await session.execute(
        select(User).where(User.id == token_data.user_id)
    )
    user = result.scalar_one_or_none()

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )

    return user


@router.get("/me", response_model=UserResponse)
async def get_current_user_info(
    current_user: User = Depends(get_current_user)
):
    return current_user


class UsernameBody(BaseModel):
    username: str


@router.get("/username/suggestion", response_model=UsernameBody, dependencies=[Depends(get_current_user)])
async def suggest_username(session: AsyncSession = Depends(get_session)):
    return UsernameBody(username=await generate_available_username(session))


@router.put("/username", response_model=UserResponse)
async def change_username(
    body: UsernameBody,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    username = body.username.strip()
    if not is_valid_username(username):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Usernames are 3 to 20 characters: letters, numbers and underscores",
        )
    if await username_taken(session, username, except_user_id=current_user.id):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken")
    current_user.username = username
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken")
    return current_user


class PrimaryCurrencyBody(BaseModel):
    currency: str


@router.put("/primary-currency", response_model=UserResponse)
async def change_primary_currency(
    body: PrimaryCurrencyBody,
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    currency = body.currency.strip().upper()
    if currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Choose one of: " + ", ".join(sorted(SUPPORTED_CURRENCIES)),
        )
    current_user.primary_currency = currency
    await session.commit()
    return current_user


@router.post("/refresh", response_model=Token)
async def refresh_token(
    token_data: TokenData = Depends(get_token_data),
    current_user: User = Depends(get_current_user),
):
    now = int(datetime.now(timezone.utc).timestamp())
    auth_time = token_data.auth_time or now
    if now - auth_time > get_app_settings().session_max_days * 86400:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired, please sign in again",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return Token(access_token=create_user_token(current_user, auth_time), token_type="bearer")
