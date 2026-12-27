"""Rendimento de uma caixinha atrelada ao CDI, com IOF, IR e resgate FIFO. Funções puras.

Convenções (o resultado é sempre uma estimativa):

- Dia útil é o dia que tem taxa na série 12 do Banco Central. Não há calendário de feriados.
- O aporte rende do dia da aplicação (inclusive) ao dia do resgate (exclusive).
- Os lançamentos não têm hora: no mesmo dia, o que desempata é a ordem de registro (`order`).
- IOF e IR usam dias corridos. O IOF incide sobre o rendimento; o IR, sobre o rendimento menos o
  IOF.
- A capitalização não arredonda no meio. O dinheiro é arredondado para centavos (meio para cima)
  em cada aporte, e o líquido sai por subtração: bruto - IOF - IR sempre fecha.
"""

from bisect import bisect_left
from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, localcontext

CENT = Decimal("0.01")
PRECISION = 34  # dígitos significativos nas contas intermediárias

# Decreto 6.306/2007, anexo: % do rendimento cobrado de IOF, do 1º ao 29º dia; do 30º em diante, 0.
_IOF_PERCENT = (
    96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50,
    46, 43, 40, 36, 33, 30, 26, 23, 20, 16, 13, 10, 6, 3,
)  # fmt: skip

# Lei 11.033/2004, art. 1º: (até quantos dias, alíquota).
_INCOME_TAX = ((180, Decimal("0.225")), (360, Decimal("0.20")), (720, Decimal("0.175")))
_INCOME_TAX_LONG = Decimal("0.15")

# (data, taxa em % ao dia), em ordem de data.
Rates = Sequence[tuple[date, Decimal]]


@dataclass(frozen=True)
class Lot:
    """Um aporte, ou o que ainda resta dele."""

    key: object
    date: date
    principal: Decimal
    order: int = 0  # posição na ordem de registro


@dataclass(frozen=True)
class Redemption:
    """Um resgate. `amount` é o que caiu na conta, ou seja, líquido."""

    key: object
    date: date
    amount: Decimal
    full: bool = False  # zerou a caixinha
    order: int = 0


@dataclass(frozen=True)
class Valuation:
    days: int
    principal: Decimal
    gross: Decimal
    earnings: Decimal
    iof: Decimal
    income_tax: Decimal
    net: Decimal


@dataclass(frozen=True)
class Replay:
    remaining: list[Lot]
    # Resgate -> quanto passou do saldo estimado.
    shortfalls: dict[object, Decimal]


def _cents(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def income_tax_rate(days: int) -> Decimal:
    return next((rate for limit, rate in _INCOME_TAX if days <= limit), _INCOME_TAX_LONG)


def iof_rate(days: int) -> Decimal:
    # Resgate no mesmo dia não rende nada; vale a alíquota do primeiro dia.
    day = max(days, 1)
    return Decimal(_IOF_PERCENT[day - 1]) / 100 if day <= len(_IOF_PERCENT) else Decimal(0)


def growth(rates: Rates, start: date, end: date, cdi_percent: Decimal) -> Decimal:
    """Fator acumulado dos dias úteis em [start, end)."""
    first = bisect_left(rates, start, key=lambda item: item[0])
    last = bisect_left(rates, end, key=lambda item: item[0])
    with localcontext(prec=PRECISION):
        factor = Decimal(1)
        for _, rate in rates[first:last]:
            factor *= 1 + rate / 100 * cdi_percent / 100
        return factor


def value(
    principal: Decimal, start: date, on: date, rates: Rates, cdi_percent: Decimal
) -> Valuation:
    """Quanto um aporte vale se for resgatado em `on`."""
    days = (on - start).days
    with localcontext(prec=PRECISION):
        gross = _cents(principal * growth(rates, start, on, cdi_percent))
        earnings = gross - principal
        iof = _cents(earnings * iof_rate(days))
        income_tax = _cents((earnings - iof) * income_tax_rate(days))
    return Valuation(days, principal, gross, earnings, iof, income_tax, gross - iof - income_tax)


def replay(
    lots: Sequence[Lot],
    redemptions: Sequence[Redemption],
    rates: Rates,
    cdi_percent: Decimal,
) -> Replay:
    """Aplica os resgates em ordem, sempre consumindo o aporte mais antigo primeiro (FIFO).

    Num resgate parcial sai do principal a mesma fração que o resgate representa do líquido do
    aporte: os tributos são proporcionais ao rendimento, então a proporção se mantém.

    "Zerou a caixinha" poupa o aporte do mesmo dia registrado depois do resgate, desde que haja
    outro anterior para ele consumir. Sem outro, o usuário só registrou o resgate primeiro.
    """
    remaining = sorted(lots, key=lambda lot: (lot.date, lot.order))
    shortfalls: dict[object, Decimal] = {}
    for redemption in sorted(redemptions, key=lambda item: (item.date, item.order)):
        need = redemption.amount
        left: list[Lot] = []
        moment = (redemption.date, redemption.order)
        spare_later = redemption.full and any((lot.date, lot.order) <= moment for lot in remaining)
        for lot in remaining:
            registered_later = (lot.date, lot.order) > moment
            if (
                lot.date > redemption.date
                or (spare_later and registered_later)
                or (not redemption.full and need <= 0)
            ):
                left.append(lot)
                continue
            net = value(lot.principal, lot.date, redemption.date, rates, cdi_percent).net
            if redemption.full or need >= net:
                need -= net
                continue
            with localcontext(prec=PRECISION):
                used = _cents(lot.principal * need / net)
            need = Decimal(0)
            if used < lot.principal:
                left.append(replace(lot, principal=lot.principal - used))
        remaining = left
        if need > 0 and not redemption.full:
            shortfalls[redemption.key] = need
    return Replay(remaining, shortfalls)
