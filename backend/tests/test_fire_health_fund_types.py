from decimal import Decimal

import pytest

from fire_health.fund_types import fund_type


@pytest.mark.parametrize(
    "name, category",
    [
        ("Sample AMC Flexi Cap Fund", "Indian stocks"),
        ("Sample AMC Large & Mid Cap Fund", "Indian stocks"),
        ("Sample AMC Small-Cap Fund", "Indian stocks"),
        ("Sample AMC ELSS Tax Saver Fund", "Indian stocks"),
        ("Sample AMC Nifty 50 Index Fund", "Indian stocks"),
        ("Sample AMC Bluechip Fund", "Indian stocks"),
        ("Sample AMC Banking & Financial Services Fund", "Indian stocks"),
        ("Sample AMC Liquid Fund", "Debt"),
        ("Sample AMC Banking & PSU Debt Fund", "Debt"),
        ("Sample AMC Gilt Fund", "Debt"),
        ("Sample AMC Nifty SDL Apr 2027 Index Fund", "Debt"),
        ("Sample AMC Nifty 5 yr Benchmark G-Sec ETF", "Debt"),
        ("Sample AMC Savings Fund", "Debt"),
        ("Sample AMC Arbitrage Fund", "Arbitrage"),
        ("Sample AMC Gold ETF Fund of Fund", "Gold and silver"),
        ("Sample AMC Silver ETF FoF", "Gold and silver"),
        ("Sample AMC Nasdaq 100 Fund of Fund", "International"),
        ("Sample AMC S&P 500 Index Fund", "International"),
        ("Sample AMC Global Innovation Fund of Fund", "International"),
        ("Sample AMC Aggressive Hybrid Fund", "Aggressive hybrid"),
        ("Sample AMC Equity Hybrid Fund", "Aggressive hybrid"),
        ("Sample AMC Conservative Hybrid Fund", "Conservative hybrid"),
        ("Sample AMC Regular Savings Fund", "Conservative hybrid"),
        ("Sample AMC Balanced Advantage Fund", "Balanced"),
        ("Sample AMC Dynamic Asset Allocation Fund", "Balanced"),
        ("Sample AMC Equity Savings Fund", "Equity savings"),
        ("Sample AMC Multi Asset Allocation Fund", "Multi asset"),
    ],
)
def test_category_comes_from_the_scheme_name(name, category):
    result = fund_type(name)

    assert result is not None
    assert result.category == category


@pytest.mark.parametrize(
    "name",
    ["Sample AMC Retirement Fund", "Sample AMC Children's Gift Fund", "Sample AMC Opportunities Fund", ""],
)
def test_a_name_with_no_category_word_is_left_for_the_user(name):
    assert fund_type(name) is None


def test_words_inside_other_words_do_not_match():
    assert fund_type("Goldman Opportunities Fund") is None


@pytest.mark.parametrize(
    "name",
    [
        "Sample AMC Flexi Cap Fund",
        "Sample AMC Aggressive Hybrid Fund",
        "Sample AMC Multi Asset Allocation Fund",
        "Sample AMC Equity Savings Fund",
        "Sample AMC Liquid Fund",
    ],
)
def test_every_mix_adds_up_to_the_whole_fund(name):
    assert sum(fund_type(name).mix.values()) == Decimal("1")


def test_hybrid_funds_split_between_stocks_and_debt():
    assert fund_type("Sample AMC Aggressive Hybrid Fund").mix == {
        "indian_stocks": Decimal("0.75"),
        "debt": Decimal("0.25"),
    }
    assert fund_type("Sample AMC Multi Asset Allocation Fund").mix == {
        "indian_stocks": Decimal("0.60"),
        "debt": Decimal("0.30"),
        "gold": Decimal("0.10"),
    }


def test_a_returned_mix_can_be_changed_without_touching_the_rules():
    first = fund_type("Sample AMC Liquid Fund")
    first.mix["debt"] = Decimal("0")

    assert fund_type("Sample AMC Liquid Fund").mix["debt"] == Decimal("1")
