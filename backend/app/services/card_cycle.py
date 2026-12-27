"""Ciclo da fatura do cartão: de que fatura é uma compra e quando ela vence (data de caixa).

Convenção (ajustável aqui em um só lugar): a fatura fecha no `closing_day`, e uma compra feita
NO dia do fechamento já entra na PRÓXIMA fatura. A fatura vence no primeiro `due_day` depois
do fechamento. Dias inexistentes no mês (31 em fevereiro) viram o último dia do mês.
"""

import calendar
from datetime import date


def _clamped(year: int, month: int, day: int) -> date:
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def _next_month(year: int, month: int) -> tuple[int, int]:
    return (year + 1, 1) if month == 12 else (year, month + 1)


def _check_day(name: str, value: int) -> None:
    if not 1 <= value <= 31:
        raise ValueError(f"{name} deve estar entre 1 e 31")


def closing_month(purchase_date: date, closing_day: int) -> tuple[int, int]:
    """(ano, mês) do fechamento da fatura em que a compra cai. Há uma fatura por mês."""
    _check_day("closing_day", closing_day)

    year, month = purchase_date.year, purchase_date.month
    if purchase_date >= _clamped(year, month, closing_day):  # fechou (ou fecha hoje): a próxima
        return _next_month(year, month)
    return year, month


def due_date_of_bill(year: int, month: int, closing_day: int, due_day: int) -> date:
    """Vencimento da fatura que fecha no mês informado."""
    _check_day("closing_day", closing_day)
    _check_day("due_day", due_day)

    closing = _clamped(year, month, closing_day)
    due = _clamped(closing.year, closing.month, due_day)
    if due <= closing:  # vencimento só pode ser depois do fechamento
        year, month = _next_month(closing.year, closing.month)
        due = _clamped(year, month, due_day)
    return due


def bill_due_date(purchase_date: date, closing_day: int, due_day: int) -> date:
    """Vencimento da fatura em que a compra cai."""
    year, month = closing_month(purchase_date, closing_day)
    return due_date_of_bill(year, month, closing_day, due_day)


def effective_date_for(
    account_type: str, purchase_date: date, closing_day: int | None, due_day: int | None
) -> date:
    """Data de caixa: conta corrente = a própria data; cartão = vencimento da fatura."""
    if account_type != "credit_card":
        return purchase_date
    if closing_day is None or due_day is None:
        raise ValueError("cartão de crédito precisa de closing_day e due_day")
    return bill_due_date(purchase_date, closing_day, due_day)
