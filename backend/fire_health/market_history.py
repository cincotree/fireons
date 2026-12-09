from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Iterable, Protocol

DIVIDEND_YIELD_PCT = Decimal("1.5")

SOURCES = {
    "stocks": "BSE Sensex year-end closing values, plus an assumed dividend yield",
    "safe": "Public Provident Fund rate, National Savings Institute, Ministry of Finance",
    "inflation": "World Bank, Inflation, consumer prices (annual %), India, CC BY 4.0",
}


class MarketYear(Protocol):
    year: int
    sensex_close: Decimal
    ppf_rate_pct: Decimal
    inflation_pct: Decimal


@dataclass(frozen=True)
class YearlyReturn:
    year: int
    stock_price_return_pct: Decimal
    safe_return_pct: Decimal
    inflation_pct: Decimal


def _pct(value: Decimal) -> Decimal:
    return value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def yearly_returns(rows: Iterable[MarketYear]) -> list[YearlyReturn]:
    by_year = {row.year: row for row in rows}
    returns = []
    for year in sorted(by_year):
        previous = by_year.get(year - 1)
        if previous is None:
            continue
        row = by_year[year]
        returns.append(
            YearlyReturn(
                year=year,
                stock_price_return_pct=_pct((row.sensex_close / previous.sensex_close - 1) * 100),
                safe_return_pct=row.ppf_rate_pct,
                inflation_pct=row.inflation_pct,
            )
        )
    return returns
