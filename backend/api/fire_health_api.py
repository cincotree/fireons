from datetime import date
from uuid import UUID
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from api.auth_api import get_current_user
from api.consent_api import require_net_worth_consent
from database.models import Account, MarketHistoryYear, User
from database.repository import BalanceRepository, ExchangeRateRepository
from database.session import get_session
from fire_health.fund_types import FUND_CATEGORIES
from fire_health.market_history import DIVIDEND_YIELD_PCT, SOURCES, yearly_returns
from fire_health.portfolio import classify

router = APIRouter(prefix="/fire-health", tags=["fire-health"])

PORTFOLIO_CURRENCY = "INR"


class MarketYearResponse(BaseModel):
    year: int
    stock_price_return_pct: Decimal
    safe_return_pct: Decimal
    inflation_pct: Decimal


class MarketHistoryResponse(BaseModel):
    years: list[MarketYearResponse]
    dividend_yield_pct: Decimal
    sources: dict[str, str]


class InvestmentResponse(BaseModel):
    account_id: str
    label: str
    value: Decimal
    as_of: date
    parts: dict[str, Decimal]
    listed: bool
    lock_age: int | None
    fund_category: str | None
    needs_type: bool


class BalanceLineResponse(BaseModel):
    account_id: str
    label: str
    value: Decimal
    as_of: date


class NotCountedResponse(BalanceLineResponse):
    reason: str


class PortfolioResponse(BaseModel):
    currency: str
    investments: list[InvestmentResponse]
    cash: list[BalanceLineResponse]
    loans: list[BalanceLineResponse]
    not_counted: list[NotCountedResponse]
    excluded_count: int
    fund_categories: list[str]


class FundCategoryRequest(BaseModel):
    category: str


def _label(name: str) -> str:
    return name.split(":")[-1]


@router.get("/market-history", response_model=MarketHistoryResponse)
async def get_market_history(
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> MarketHistoryResponse:
    rows = (await session.execute(select(MarketHistoryYear))).scalars().all()
    return MarketHistoryResponse(
        years=[MarketYearResponse(**vars(item)) for item in yearly_returns(rows)],
        dividend_yield_pct=DIVIDEND_YIELD_PCT,
        sources=SOURCES,
    )


@router.get("/portfolio", response_model=PortfolioResponse)
async def get_portfolio(
    current_user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> PortfolioResponse:
    balances = await BalanceRepository(session).get_latest_balances(user_id=current_user.id)
    rates = ExchangeRateRepository(session)
    investments, cash, loans, not_counted = [], [], [], []
    excluded = 0
    for balance in balances:
        account = balance.account
        conversion = await rates.convert_amount(balance.amount, balance.currency, PORTFOLIO_CURRENCY)
        if not conversion.rate_available:
            excluded += 1
            continue
        value = abs(conversion.amount).quantize(Decimal("0.01"))
        line = {"account_id": account.id, "label": _label(account.name), "value": value, "as_of": balance.date}
        found = classify(account.name, account.account_type.value, account.meta)
        if found.kind == "cash":
            cash.append(BalanceLineResponse(**line))
        elif found.kind == "loan":
            loans.append(BalanceLineResponse(**line))
        elif found.kind == "not_counted":
            not_counted.append(NotCountedResponse(**line, reason=found.reason or ""))
        else:
            investments.append(
                InvestmentResponse(
                    **line,
                    parts=found.parts,
                    listed=found.listed,
                    lock_age=found.lock_age,
                    fund_category=found.fund_category,
                    needs_type=found.needs_type,
                )
            )
    return PortfolioResponse(
        currency=PORTFOLIO_CURRENCY,
        investments=investments,
        cash=cash,
        loans=loans,
        not_counted=not_counted,
        excluded_count=excluded,
        fund_categories=FUND_CATEGORIES,
    )


@router.put("/holdings/{account_id}/fund-category")
async def set_fund_category(
    account_id: str,
    body: FundCategoryRequest,
    current_user: User = Depends(require_net_worth_consent),
    session: AsyncSession = Depends(get_session),
) -> dict[str, str]:
    if body.category not in FUND_CATEGORIES:
        raise HTTPException(status_code=422, detail="unknown_fund_category")
    try:
        UUID(account_id)
    except ValueError:
        raise HTTPException(status_code=404, detail="account_not_found")
    account = await session.get(Account, account_id)
    if account is None or account.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="account_not_found")
    account.meta = {**(account.meta or {}), "fund_category": body.category}
    await session.commit()
    return {"account_id": account_id, "fund_category": body.category}
