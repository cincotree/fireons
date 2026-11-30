import argparse
import asyncio
import math
import os
import secrets
import sys
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.engine import make_url

from app_config import get_app_settings
from auth_utils import create_user_token
from consent import NET_WORTH_NOTICE_VERSION, NET_WORTH_PURPOSE, has_net_worth_consent
from database.config import get_settings
from database.models import Account, ConsentRecord, User
from database.repository import AccountRepository, BalanceRepository
from database.session import session_context

LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "postgres"}
HISTORY_MONTHS = 36

DEMO_ACCOUNTS: list[tuple[str, str, int, int, int]] = [
    ("Assets:Mutual funds:Parag Parikh Flexi Cap", "Folio 4471", 900000, 2810000, HISTORY_MONTHS),
    ("Assets:Mutual funds:Axis ELSS Tax Saver", "Folio 9132", 700000, 1430000, HISTORY_MONTHS),
    ("Assets:Mutual funds:ICICI Pru Nifty 50 Index", "Folio 2208", 300000, 1260000, HISTORY_MONTHS),
    ("Assets:Mutual funds:HDFC Balanced Advantage", "Folio 5520", 400000, 1040000, HISTORY_MONTHS),
    ("Assets:EPF:EPFO passbook", "UAN ending 4821", 2400000, 3980000, HISTORY_MONTHS),
    ("Assets:Stocks:Zerodha demat", "Demat holdings", 900000, 2240000, HISTORY_MONTHS),
    ("Assets:Stocks:ICICI Direct demat", "Demat holdings", 500000, 880000, HISTORY_MONTHS),
    ("Assets:Fixed deposits:SBI FD", "Matures Mar 2027", 1000000, 1000000, HISTORY_MONTHS),
    ("Assets:Fixed deposits:HDFC FD", "Matures Aug 2027", 500000, 676480, HISTORY_MONTHS),
    ("Assets:Fixed deposits:Post office TD", "Matures Jan 2028", 280000, 300000, 10),
    ("Assets:Bank:HDFC Savings", "Ending 6789", 250000, 362000, HISTORY_MONTHS),
    ("Assets:Bank:Kotak Savings", "Ending 2231", 90000, 118000, HISTORY_MONTHS),
    ("Liabilities:Home loan:SBI Home Loan", "Monthly EMI", 2950000, 1860000, HISTORY_MONTHS),
    ("Liabilities:Credit card:HDFC Regalia", "Statement balance", 60000, 42000, HISTORY_MONTHS),
]


def ensure_local_database(database_url: str, app_env: str | None) -> None:
    if app_env:
        raise ValueError(f"Refusing to seed demo data with APP_ENV={app_env!r}. This task is for local development only.")
    host = make_url(database_url).host
    if host not in LOCAL_HOSTS:
        raise ValueError(f"Refusing to seed demo data into database host {host!r}. Point DATABASE_URL at a local database.")


def balance_history(start: int, end: int, months: int, seed: int, today: date) -> list[tuple[date, Decimal]]:
    history = []
    for months_ago in range(months, -1, -1):
        progress = (months - months_ago) / months if months else 1
        trend = start + (end - start) * progress**1.15
        wobble = 0 if months_ago == 0 else math.sin(months_ago * 0.9 + seed) * 0.035 * end
        on = today - timedelta(days=round(months_ago * 30.4))
        history.append((on, Decimal(max(0, round(trend + wobble)))))
    return history


async def _existing_user(session, username: str) -> User:
    user = await session.scalar(select(User).where(func.lower(User.username) == username.strip().lower()))
    if user is None:
        raise ValueError(f"No user named {username.strip()!r}. Sign in once to create the account, then try again.")
    taken = set(
        await session.scalars(
            select(Account.name).where(Account.user_id == user.id, Account.name.in_([a[0] for a in DEMO_ACCOUNTS]))
        )
    )
    if taken:
        raise ValueError(f"{user.username} already has the demo accounts, so nothing was added.")
    return user


async def _new_user(session) -> User:
    suffix = secrets.token_hex(2)
    user = User(
        email=f"demo-networth-{suffix}@example.com",
        username=f"DemoInvestor{suffix}",
        primary_currency="INR",
    )
    session.add(user)
    await session.flush()
    return user


async def seed_demo(today: date | None = None, username: str | None = None) -> User:
    today = today or date.today()
    async with session_context() as session:
        user = await _existing_user(session, username) if username else await _new_user(session)
        if not await has_net_worth_consent(session, user.id):
            session.add(
                ConsentRecord(
                    user_id=user.id,
                    purpose=NET_WORTH_PURPOSE,
                    notice_version=NET_WORTH_NOTICE_VERSION,
                    granted=True,
                )
            )
        accounts = AccountRepository(session)
        balances = BalanceRepository(session)
        for index, (name, note, start, end, months) in enumerate(DEMO_ACCOUNTS):
            history = balance_history(start, end, months, index, today)
            account = await accounts.create(
                name=name,
                open_date=history[0][0],
                currency="INR",
                description=note,
                user_id=user.id,
            )
            for on, amount in history:
                await balances.create_or_update(account_id=account.id, date=on, amount=amount, currency="INR")
        await session.flush()
        return user


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Add three years of demo net worth history to a new demo user, or to an existing user. "
        "Local development only."
    )
    parser.add_argument("--username", help="add the demo accounts to this existing user instead of a new one")
    args = parser.parse_args()
    try:
        ensure_local_database(get_settings().database_url, os.environ.get("APP_ENV"))
        user = asyncio.run(seed_demo(username=args.username))
    except ValueError as error:
        print(error, file=sys.stderr)
        return 1
    token = create_user_token(user)
    if args.username:
        print(f"Added {len(DEMO_ACCOUNTS)} demo accounts to {user.username}.")
    else:
        print(f"Created {user.username} with {len(DEMO_ACCOUNTS)} accounts.")
    print("Sign in as this user (link valid for 30 minutes):")
    print(f"{get_app_settings().frontend_url.rstrip('/')}/auth/callback/#token={token}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
