from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, EmailStr
from sqlalchemy.exc import IntegrityError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app_config import get_app_settings
from auth_utils import Token, create_access_token, decode_token
from database.models import User
from database.session import get_session
from usernames import generate_available_username, is_valid_username, username_taken

router = APIRouter(prefix="/auth", tags=["authentication"])
security = HTTPBearer()


class UserResponse(BaseModel):
    id: str
    email: Optional[EmailStr] = None
    username: str
    username_claimed: bool = True
    full_name: Optional[str] = None
    location: Optional[str] = None
    primary_currency: str = "USD"

    class Config:
        from_attributes = True


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    session: AsyncSession = Depends(get_session)
) -> User:
    token = credentials.credentials
    token_data = decode_token(token)

    if token_data is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not validate credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )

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
    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        username=current_user.username,
        username_claimed=current_user.username_claimed,
        full_name=current_user.full_name,
        location=current_user.location,
        primary_currency=current_user.primary_currency,
    )


class UsernameRequest(BaseModel):
    username: str


class UsernameSuggestion(BaseModel):
    username: str


@router.get("/username/suggestion", response_model=UsernameSuggestion)
async def suggest_username(
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
):
    return UsernameSuggestion(username=await generate_available_username(session))


@router.put("/username", response_model=UserResponse)
async def claim_username(
    body: UsernameRequest,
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
    current_user.username_claimed = True
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken")
    return UserResponse(
        id=current_user.id,
        email=current_user.email,
        username=current_user.username,
        username_claimed=True,
        full_name=current_user.full_name,
        location=current_user.location,
        primary_currency=current_user.primary_currency,
    )


@router.post("/refresh", response_model=Token)
async def refresh_token(
    credentials: HTTPAuthorizationCredentials = Depends(security),
    current_user: User = Depends(get_current_user),
):
    token_data = decode_token(credentials.credentials)
    now = int(datetime.now(timezone.utc).timestamp())
    auth_time = token_data.auth_time if token_data and token_data.auth_time else now
    if now - auth_time > get_app_settings().session_max_days * 86400:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired, please sign in again",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(
        data={
            "sub": current_user.id,
            "username": current_user.username,
            "email": current_user.email,
            "auth_time": auth_time,
        }
    )
    return Token(access_token=access_token, token_type="bearer")
