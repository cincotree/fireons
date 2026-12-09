import re
from dataclasses import dataclass
from decimal import Decimal

INDIAN_STOCKS = "indian_stocks"
INTERNATIONAL_STOCKS = "international_stocks"
DEBT = "debt"
GOLD = "gold"


@dataclass(frozen=True)
class FundType:
    category: str
    mix: dict[str, Decimal]


def _mix(**shares: str) -> dict[str, Decimal]:
    return {name: Decimal(share) for name, share in shares.items()}


_RULES: list[tuple[str, tuple[str, ...], dict[str, Decimal]]] = [
    ("Multi asset", ("multi asset",), _mix(indian_stocks="0.60", debt="0.30", gold="0.10")),
    ("Equity savings", ("equity savings",), _mix(indian_stocks="0.35", debt="0.65")),
    (
        "Aggressive hybrid",
        ("aggressive hybrid", "equity hybrid", "hybrid equity", "equity and debt"),
        _mix(indian_stocks="0.75", debt="0.25"),
    ),
    (
        "Conservative hybrid",
        ("conservative hybrid", "debt hybrid", "hybrid debt", "regular savings", "monthly income"),
        _mix(indian_stocks="0.20", debt="0.80"),
    ),
    (
        "Balanced",
        ("balanced advantage", "balanced hybrid", "dynamic asset allocation", "asset allocation"),
        _mix(indian_stocks="0.50", debt="0.50"),
    ),
    ("Gold and silver", ("gold", "silver", "precious metal"), _mix(gold="1")),
    (
        "International",
        (
            "international", "global", "overseas", "world", "nasdaq", "s and p 500", "us equity",
            "us bluechip", "us flexible", "us specific", "nyse", "fang", "greater china", "hang seng",
            "japan", "europe", "emerging market", "asia", "taiwan",
        ),
        _mix(international_stocks="1"),
    ),
    ("Arbitrage", ("arbitrage",), _mix(debt="1")),
    (
        "Debt",
        (
            "liquid", "overnight", "money market", "ultra short", "low duration", "short duration",
            "short term", "medium duration", "medium to long", "long duration", "dynamic bond",
            "corporate bond", "credit risk", "banking and psu", "gilt", "g sec", "gsec", "sdl",
            "floater", "floating rate", "debt", "bond", "income", "treasury", "savings fund",
            "target maturity", "constant maturity", "fixed maturity", "fmp", "cash",
        ),
        _mix(debt="1"),
    ),
    (
        "Indian stocks",
        (
            "large cap", "largecap", "mid cap", "midcap", "small cap", "smallcap", "flexi cap",
            "flexicap", "multi cap", "multicap", "large and mid cap", "focused", "value", "contra",
            "dividend yield", "elss", "tax saver", "tax saving", "equity", "index", "nifty", "sensex",
            "bluechip", "top 100", "top 200", "etf", "banking and financial", "pharma", "healthcare",
            "infrastructure", "technology", "consumption", "manufacturing", "psu", "mnc",
            "innovation", "momentum", "quality", "low volatility", "business cycle", "special opportunities",
        ),
        _mix(indian_stocks="1"),
    ),
]

_COMPILED = [
    (category, [re.compile(rf"(?<![a-z0-9]){re.escape(word)}(?![a-z0-9])") for word in words], mix)
    for category, words, mix in _RULES
]


def _normalise(name: str) -> str:
    text = name.lower().replace("&", " and ").replace("-", " ").replace("/", " ").replace(".", "")
    return re.sub(r"\s+", " ", text).strip()


FUND_CATEGORIES = [category for category, _, _ in _RULES]


def fund_type_for_category(category: str) -> FundType | None:
    for name, _, mix in _RULES:
        if name == category:
            return FundType(category=name, mix=dict(mix))
    return None


def fund_type(scheme_name: str) -> FundType | None:
    text = _normalise(scheme_name)
    for category, patterns, mix in _COMPILED:
        if any(pattern.search(text) for pattern in patterns):
            return FundType(category=category, mix=dict(mix))
    return None
