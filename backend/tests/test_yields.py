"""Rendimento, IR, IOF e resgate FIFO: funções puras, com taxas inventadas."""

from datetime import date, timedelta
from decimal import Decimal

import pytest

from app.services import yields
from app.services.yields import Lot, Redemption

D = Decimal


def daily(start: date, end: date, value: str) -> list[tuple[date, Decimal]]:
    """Uma taxa em cada dia de semana de [start, end]."""
    days = (start + timedelta(n) for n in range((end - start).days + 1))
    return [(day, D(value)) for day in days if day.weekday() < 5]


@pytest.mark.parametrize(
    ("days", "rate"),
    [
        (0, "0.225"),
        (180, "0.225"),
        (181, "0.20"),
        (360, "0.20"),
        (361, "0.175"),
        (720, "0.175"),
        (721, "0.15"),
    ],
)
def test_income_tax_brackets(days: int, rate: str):
    assert yields.income_tax_rate(days) == D(rate)


@pytest.mark.parametrize(
    ("days", "rate"),
    [(1, "0.96"), (10, "0.66"), (15, "0.50"), (29, "0.03"), (30, "0"), (31, "0")],
)
def test_iof_table(days: int, rate: str):
    assert yields.iof_rate(days) == D(rate)


def test_iof_never_increases_with_time():
    rates = [yields.iof_rate(day) for day in range(1, 31)]
    assert rates == sorted(rates, reverse=True)


def test_growth_compounds_only_days_with_a_rate():
    # Sexta a segunda: só a sexta tem taxa no intervalo [sexta, segunda).
    rates = daily(date(2026, 3, 6), date(2026, 3, 9), "0.05")
    assert yields.growth(rates, date(2026, 3, 6), date(2026, 3, 9), D(100)) == D("1.0005")
    # Dois dias úteis: juros sobre juros.
    assert yields.growth(rates, date(2026, 3, 6), date(2026, 3, 10), D(100)) == D("1.00100025")


def test_growth_applies_the_cdi_percentage():
    rates = daily(date(2026, 3, 2), date(2026, 3, 2), "0.05")
    assert yields.growth(rates, date(2026, 3, 2), date(2026, 3, 3), D(110)) == D("1.00055")


@pytest.mark.parametrize(
    ("start", "end"),
    [(date(2026, 3, 2), date(2026, 3, 2)), (date(2026, 3, 7), date(2026, 3, 9))],
)
def test_no_yield_on_the_same_day_or_over_a_weekend(start: date, end: date):
    rates = daily(date(2026, 3, 1), date(2026, 3, 31), "0.05")
    assert yields.growth(rates, start, end, D(100)) == 1


def test_iof_comes_before_income_tax():
    # 10 dias: rendimento 10,00; IOF 66% = 6,60; IR 22,5% de 3,40 = 0,77 (0,765 para cima).
    rates = [(date(2026, 3, 2), D("1"))]
    value = yields.value(D("1000.00"), date(2026, 3, 2), date(2026, 3, 12), rates, D(100))
    assert (value.days, value.gross, value.earnings) == (10, D("1010.00"), D("10.00"))
    assert (value.iof, value.income_tax, value.net) == (D("6.60"), D("0.77"), D("1002.63"))


def test_value_is_exact_with_large_amounts():
    rates = [(date(2025, 1, 2), D("0.055131"))]
    value = yields.value(D("9999999999.99"), date(2025, 1, 2), date(2025, 3, 3), rates, D(100))
    assert value.gross == D("10005513099.99")
    assert value.net == value.gross - value.income_tax - value.iof


def test_redemption_consumes_the_oldest_lot_first_and_part_of_the_next():
    # Aporte antigo (mais de 720 dias, IR 15%) rendeu 10%; o novo (IR 22,5%) rendeu 0%.
    rates = [(date(2024, 1, 2), D("10"))]
    lots = [
        Lot("new", date(2026, 3, 2), D("500.00")),
        Lot("old", date(2024, 1, 2), D("1000.00")),
    ]
    # O antigo vale 1100,00 bruto e 1085,00 líquido; sobram 200,00 para tirar do novo.
    result = yields.replay(lots, [Redemption("r", date(2026, 3, 12), D("1285.00"))], rates, D(100))
    assert result.remaining == [Lot("new", date(2026, 3, 2), D("300.00"))]
    assert result.shortfalls == {}


def test_partial_redemption_takes_a_proportional_share_of_the_principal():
    rates = [(date(2024, 1, 2), D("10"))]
    lots = [Lot("old", date(2024, 1, 2), D("1000.00"))]
    # Líquido do aporte: 1085,00. Metade dele é metade do principal.
    result = yields.replay(lots, [Redemption("r", date(2026, 3, 12), D("542.50"))], rates, D(100))
    assert result.remaining == [Lot("old", date(2024, 1, 2), D("500.00"))]


@pytest.mark.parametrize("full", [False, True])
def test_redemption_above_the_estimate_empties_the_lots_and_reports_the_difference(full: bool):
    lots = [Lot("a", date(2026, 3, 2), D("100.00"))]
    redemption = Redemption("r", date(2026, 3, 3), D("100.05"), full=full)
    result = yields.replay(lots, [redemption], [], D(100))
    assert result.remaining == []
    assert result.shortfalls == {"r": D("0.05")}


def test_full_redemption_empties_everything_whatever_the_amount():
    lots = [
        Lot("a", date(2026, 3, 2), D("100.00")),
        Lot("b", date(2026, 3, 3), D("100.00")),
        Lot("later", date(2026, 3, 20), D("50.00")),
    ]
    result = yields.replay(
        lots, [Redemption("r", date(2026, 3, 10), D("190.00"), full=True)], [], D(100)
    )
    assert result.remaining == [Lot("later", date(2026, 3, 20), D("50.00"))]
    assert result.shortfalls == {}


def test_same_day_contribution_is_available_and_later_ones_are_not():
    lots = [Lot("same", date(2026, 3, 10), D("100.00")), Lot("later", date(2026, 3, 11), D("9.00"))]
    result = yields.replay(lots, [Redemption("r", date(2026, 3, 10), D("150.00"))], [], D(100))
    assert result.remaining == [Lot("later", date(2026, 3, 11), D("9.00"))]
    assert result.shortfalls == {"r": D("50.00")}


@pytest.mark.parametrize("full", [True, False], ids=["zerou", "parcial"])
def test_contribution_registered_after_a_same_day_redemption_survives(full: bool):
    day = date(2026, 3, 10)
    lots = [Lot("old", day, Decimal("100.00"), order=0), Lot("new", day, Decimal("50.00"), order=2)]
    redemption = Redemption("r", day, Decimal("100.00"), full, order=1)

    result = yields.replay(lots, [redemption], [], Decimal("100"))

    assert [(lot.key, lot.principal) for lot in result.remaining] == [("new", Decimal("50.00"))]
    assert result.shortfalls == {}


@pytest.mark.parametrize("full", [True, False], ids=["zerou", "parcial"])
def test_redemption_linked_before_its_same_day_contribution_still_consumes_it(full: bool):
    day = date(2026, 3, 10)
    lots = [Lot("only", day, Decimal("100.00"), order=1)]
    redemption = Redemption("r", day, Decimal("100.00"), full, order=0)

    result = yields.replay(lots, [redemption], [], Decimal("100"))

    assert result.remaining == []
    assert result.shortfalls == {}
