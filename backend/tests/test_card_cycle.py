from datetime import date

import pytest

from app.services.card_cycle import bill_due_date, effective_date_for


def test_purchase_before_closing_goes_to_bill_closing_this_month() -> None:
    # fecha dia 3, vence dia 10: compra dia 2 entra na fatura que fecha 03/01 e vence 10/01
    assert bill_due_date(date(2025, 1, 2), closing_day=3, due_day=10) == date(2025, 1, 10)


def test_purchase_on_closing_day_goes_to_next_bill() -> None:
    # convenção: no dia do fechamento a compra já cai na próxima fatura
    assert bill_due_date(date(2025, 1, 3), closing_day=3, due_day=10) == date(2025, 2, 10)


def test_purchase_after_closing_goes_to_next_bill() -> None:
    assert bill_due_date(date(2025, 1, 26), closing_day=3, due_day=10) == date(2025, 2, 10)


def test_cycle_crossing_the_year_boundary() -> None:
    assert bill_due_date(date(2025, 12, 20), closing_day=3, due_day=10) == date(2026, 1, 10)


def test_due_day_before_closing_day_falls_in_the_following_month() -> None:
    # fecha dia 25, vence dia 5: compra dia 10/01 fecha 25/01 e vence 05/02
    assert bill_due_date(date(2025, 1, 10), closing_day=25, due_day=5) == date(2025, 2, 5)


def test_due_day_before_closing_day_after_closing() -> None:
    # compra dia 25/01 vai para a fatura que fecha 25/02 e vence 05/03
    assert bill_due_date(date(2025, 1, 25), closing_day=25, due_day=5) == date(2025, 3, 5)


def test_closing_day_31_is_clamped_in_short_months() -> None:
    # fevereiro/2025 termina no dia 28: o fechamento é 28/02; compra no dia 28 vai para a próxima
    assert bill_due_date(date(2025, 2, 15), closing_day=31, due_day=10) == date(2025, 3, 10)
    assert bill_due_date(date(2025, 2, 28), closing_day=31, due_day=10) == date(2025, 4, 10)


def test_due_day_31_is_clamped_in_short_months() -> None:
    assert bill_due_date(date(2025, 1, 10), closing_day=20, due_day=31) == date(2025, 1, 31)
    assert bill_due_date(date(2025, 2, 1), closing_day=20, due_day=30) == date(2025, 2, 28)


def test_effective_date_of_checking_account_is_the_date_itself() -> None:
    purchase = date(2025, 1, 26)

    assert effective_date_for("checking", purchase, closing_day=None, due_day=None) == purchase


def test_effective_date_of_credit_card_is_the_bill_due_date() -> None:
    result = effective_date_for("credit_card", date(2025, 1, 26), closing_day=3, due_day=10)

    assert result == date(2025, 2, 10)


def test_credit_card_without_days_is_an_error() -> None:
    with pytest.raises(ValueError):
        effective_date_for("credit_card", date(2025, 1, 26), closing_day=None, due_day=None)


@pytest.mark.parametrize("closing_day,due_day", [(0, 10), (32, 10), (3, 0), (3, 32)])
def test_days_out_of_range_are_rejected(closing_day: int, due_day: int) -> None:
    with pytest.raises(ValueError):
        bill_due_date(date(2025, 1, 2), closing_day=closing_day, due_day=due_day)
