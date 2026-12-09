import re
import secrets

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from database.models import User

USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9_]{3,20}$")

ADJECTIVES = (
    "Amber", "Brisk", "Calm", "Clever", "Copper", "Daring", "Eager", "Gentle", "Golden", "Hazel",
    "Jolly", "Keen", "Lucky", "Mellow", "Nimble", "Plucky", "Quiet", "Rapid", "Silver", "Steady",
    "Sunny", "Swift", "Tidy", "Vivid", "Witty",
)
NOUNS = (
    "Badger", "Falcon", "Heron", "Ibex", "Jaguar", "Kestrel", "Lynx", "Marten", "Narwhal", "Otter",
    "Panda", "Quokka", "Raven", "Sparrow", "Tiger", "Urchin", "Viper", "Walrus", "Yak", "Zebra",
)


def is_valid_username(value: str) -> bool:
    return USERNAME_PATTERN.fullmatch(value) is not None


def random_username() -> str:
    adjective = secrets.choice(ADJECTIVES)
    noun = secrets.choice(NOUNS)
    return f"{adjective}{noun}{secrets.randbelow(10000):04d}"


async def username_taken(session: AsyncSession, username: str, except_user_id: str | None = None) -> bool:
    query = select(User.id).where(func.lower(User.username) == username.lower())
    if except_user_id is not None:
        query = query.where(User.id != except_user_id)
    return await session.scalar(query) is not None


async def generate_available_username(session: AsyncSession) -> str:
    for _ in range(20):
        candidate = random_username()
        if not await username_taken(session, candidate):
            return candidate
    return f"{random_username()}{secrets.token_hex(2)}"[:20]
