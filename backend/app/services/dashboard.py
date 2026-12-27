"""Dashboard de gastos: uma consulta ao banco e o resto em funções puras.

`load_spending` traz o gasto já somado por dia, categoria e instituição; `build_dashboard` monta a
resposta a partir dessas linhas, sem acessar o banco, e por isso é fácil de testar e de ler.

O que é gasto: saída (`amount < 0`) que não está fora dos relatórios e cuja categoria é de gasto ou
não existe. Aqui todo valor já aparece positivo ("gastei 10"), e não com o sinal do banco.

Reembolso (entrada que o banco marca como tal, em categoria de gasto) abate o gasto da mesma
instituição, categoria e mês (`apply_refunds`). Depois disso, `amount` é o gasto líquido.
"""

import calendar
from bisect import bisect_left, bisect_right
from collections import defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from operator import attrgetter

from sqlalchemy import BigInteger, ColumnElement, cast, func, or_, select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction
from app.schemas.dashboard import (
    BankFilter,
    BankPeriodsRead,
    BanksByDayRead,
    BankSeriesRead,
    BankTotalRead,
    CategoriesRead,
    CategoryGroupRead,
    CategoryItemRead,
    CategoryPeriodRead,
    DashboardRead,
    DateBasis,
    MonthSpendingRead,
    PeriodRead,
    PeriodValues,
    SeasonalityRead,
    YearRead,
)

INSTITUTIONS = ("nubank", "inter", "other")  # ordem de exibição
PREVIOUS_MONTHS = 2  # quantos meses anteriores aparecem ao fundo do gráfico por dia
UNCATEGORIZED = CategoryGroupRead(id="uncategorized", name="Sem categoria", color="neutral")

ZERO = Decimal("0.00")
CENT = Decimal("0.01")
_day_of = attrgetter("day")


@dataclass(frozen=True)
class DailySpending:
    """Gasto somado de um dia, numa categoria e numa instituição."""

    day: date
    category_id: str
    bank: str
    amount: Decimal  # líquido, depois de `apply_refunds`
    count: int
    refunded: Decimal = Decimal("0.00")  # quanto do gasto do dia os reembolsos cobriram

    @property
    def gross(self) -> Decimal:
        return self.amount + self.refunded


@dataclass(frozen=True)
class Span:
    """Intervalo de dias, com as duas pontas incluídas."""

    start: date
    end: date

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1


# --- Consulta ---------------------------------------------------------------------------------


def load_dashboard(
    session: Session, *, bank: BankFilter, basis: DateBasis, year: int, month: int, today: date
) -> DashboardRead:
    month_span = considered_span(year, month, today, basis)
    banks = selected_banks(session, bank)
    groups = {
        str(row.id): CategoryGroupRead(id=str(row.id), name=row.name, color=row.color)
        for row in session.execute(select(Category.id, Category.name, Category.color))
    }
    return build_dashboard(
        load_net_spending(session, basis=basis, banks=banks, until=month_span.end),
        bank=bank,
        basis=basis,
        banks=banks,
        month_span=month_span,
        groups=groups,
    )


def selected_banks(session: Session, bank: BankFilter) -> list[str]:
    """ "Todos" são as instituições que têm conta cadastrada, inclusive `other`."""
    if bank != "all":
        return [bank]
    present = set(session.scalars(select(Account.institution).distinct()))
    return [institution for institution in INSTITUTIONS if institution in present]


def day_column(basis: DateBasis):
    """A data que vale na visão escolhida: a da compra ou a de caixa."""
    return Transaction.date if basis == "date" else Transaction.effective_date


def spending_conditions(banks: Sequence[str]) -> tuple:
    """O que é gasto. Dashboard e relatório usam as mesmas condições, então os totais batem.

    Quem usa precisa juntar Account e, por fora (outer join), Category.
    """
    return (
        Transaction.amount < 0,
        Transaction.exclude_from_reports.is_(False),
        or_(Transaction.category_id.is_(None), Category.kind == "expense"),
        Account.institution.in_(banks),
    )


def refund_conditions(banks: Sequence[str]) -> tuple:
    """O que abate gasto: entrada marcada pelo banco como reembolso, em categoria de gasto.

    Pix recebido comum nunca abate, e reembolso sem categoria de gasto (Renda, A confirmar, sem
    categoria) também não. Mesmas junções de `spending_conditions`.
    """
    return (
        Transaction.amount > 0,
        Transaction.exclude_from_reports.is_(False),
        # `lower`: o LIKE diferencia maiúsculas no Postgres e não no SQLite.
        func.lower(Transaction.bank_type).like("reembolso recebido%"),
        Category.kind == "expense",
        Account.institution.in_(banks),
    )


def load_net_spending(
    session: Session, *, basis: DateBasis, banks: Sequence[str], until: date
) -> list[DailySpending]:
    """O gasto até `until`, já com os reembolsos até essa data abatidos."""
    spending = _load_daily(
        session, spending_conditions(banks), -Transaction.amount, basis=basis, until=until
    )
    refunds = _load_daily(
        session, refund_conditions(banks), Transaction.amount, basis=basis, until=until
    )
    return apply_refunds(spending, refunds)


def amount_in_cents(value) -> ColumnElement[int]:
    """Arredonda cada lançamento no banco, antes da soma ou da leitura pelo ORM."""
    return cast(func.round(value * 100), BigInteger)


def _load_daily(
    session: Session, conditions: tuple, value, *, basis: DateBasis, until: date
) -> list[DailySpending]:
    """Soma `value` (um valor positivo) por dia, categoria e instituição, em ordem de data."""
    day = day_column(basis)
    # Soma em centavos inteiros: o SQLite guarda NUMERIC como ponto flutuante, e somar floats
    # acumula erro. Cada valor vira inteiro ANTES da soma, que então é exata nos dois bancos.
    cents = func.sum(amount_in_cents(value))
    query = (
        select(day, Transaction.category_id, Account.institution, cents, func.count())
        .join(Account, Account.id == Transaction.account_id)
        .outerjoin(Category, Category.id == Transaction.category_id)
        .where(*conditions, day <= until)
        .group_by(day, Transaction.category_id, Account.institution)
        .order_by(day)
    )
    return [
        DailySpending(
            day=spent_on,
            category_id=str(category_id) if category_id else UNCATEGORIZED.id,
            bank=institution,
            amount=Decimal(int(total)).scaleb(-2),  # centavos -> reais, sem passar por float
            count=count,
        )
        for spent_on, category_id, institution, total, count in session.execute(query)
    ]


# --- Reembolsos -------------------------------------------------------------------------------


def refund_key(bank: str, category_id: str, day: date) -> tuple[str, str, int, int]:
    """Um reembolso só abate gasto com a mesma instituição, categoria e mês."""
    return bank, category_id, day.year, day.month


def apply_refunds(
    spending: Sequence[DailySpending], refunds: Sequence[DailySpending]
) -> list[DailySpending]:
    """Distribui cada reembolso sobre os gastos da mesma chave, sem deixar nada negativo.

    Começa pelo gasto mais recente até o dia do reembolso (o provável original) e, se sobrar,
    segue para os posteriores do mesmo mês. O que passar do gasto do mês não abate nada. Assim
    todo total (dia, categoria, conta, mês, ano) é só a soma das linhas, e nunca é negativo.

    As duas listas vêm em ordem de data; a resposta mantém a ordem de `spending`.
    """
    result = list(spending)
    positions: dict[tuple[str, str, int, int], list[int]] = defaultdict(list)
    for index, row in enumerate(result):
        positions[refund_key(row.bank, row.category_id, row.day)].append(index)

    for refund in refunds:
        own = positions.get(refund_key(refund.bank, refund.category_id, refund.day), [])
        earlier = [i for i in own if result[i].day <= refund.day]
        later = [i for i in own if result[i].day > refund.day]
        left = refund.amount
        for index in (*reversed(earlier), *later):
            row = result[index]
            used = min(left, row.amount)
            result[index] = replace(row, amount=row.amount - used, refunded=row.refunded + used)
            left -= used
    return result


# --- Calendário -------------------------------------------------------------------------------


def _last_day(year: int, month: int) -> int:
    return calendar.monthrange(year, month)[1]


def _shift_month(year: int, month: int, delta: int) -> tuple[int, int]:
    index = year * 12 + (month - 1) + delta
    return index // 12, index % 12 + 1


def _month_span(year: int, month: int, until_day: int | None = None) -> Span:
    """Do dia 1 até `until_day` (ou até o fim), respeitando o tamanho do mês."""
    last = _last_day(year, month)
    return Span(date(year, month, 1), date(year, month, min(until_day or last, last)))


def considered_span(year: int, month: int, today: date, basis: DateBasis) -> Span:
    """Dias do mês que entram na conta.

    Pela data da compra, o mês corrente vai até hoje. Pela data de caixa ele vale inteiro: a
    fatura que vence semana que vem já é conhecida, e cortar em hoje a esconderia.
    """
    is_current = (year, month) == (today.year, today.month)
    return _month_span(year, month, today.day if is_current and basis == "date" else None)


def _is_whole_month(span: Span) -> bool:
    return span.end.day == _last_day(span.end.year, span.end.month)


def _same_days(span: Span, months_back: int) -> Span:
    """Os mesmos dias do mês, `months_back` meses antes. Mês completo compara com mês completo."""
    year, month = _shift_month(span.end.year, span.end.month, -months_back)
    return _month_span(year, month, None if _is_whole_month(span) else span.end.day)


# --- Contas -----------------------------------------------------------------------------------


def _within(rows: Sequence[DailySpending], span: Span) -> Sequence[DailySpending]:
    """Linhas do período. `rows` está em ordem de data, então basta achar as duas pontas."""
    start = bisect_left(rows, span.start, key=_day_of)
    return rows[start : bisect_right(rows, span.end, key=_day_of)]


def _total(rows: Sequence[DailySpending], span: Span) -> Decimal:
    return sum((row.amount for row in _within(rows, span)), ZERO)


def _gross(rows: Sequence[DailySpending], span: Span) -> Decimal:
    return sum((row.gross for row in _within(rows, span)), ZERO)


def _group_by(
    rows: Iterable[DailySpending], key: Callable[[DailySpending], str]
) -> dict[str, list[DailySpending]]:
    """Separa as linhas em listas, mantendo a ordem de data dentro de cada uma."""
    grouped: dict[str, list[DailySpending]] = defaultdict(list)
    for row in rows:
        grouped[key(row)].append(row)
    return grouped


def _divide(value: Decimal, by: int) -> Decimal:
    return (value / by).quantize(CENT, ROUND_HALF_UP)


def _percent_change(current: Decimal, previous: Decimal) -> str | None:
    """Variação com uma casa ("2.5"); None quando não há base para comparar."""
    if previous == 0:
        return None
    change = ((current - previous) * 100 / previous).quantize(Decimal("0.1"), ROUND_HALF_UP)
    return str(change if change else abs(change))  # evita "-0.0"


def _daily(rows: Sequence[DailySpending], span: Span) -> list[Decimal]:
    by_day: dict[date, Decimal] = defaultdict(lambda: ZERO)
    for row in _within(rows, span):
        by_day[row.day] += row.amount
    return [by_day[span.start + timedelta(days=i)] for i in range(span.days)]


# --- Montagem ---------------------------------------------------------------------------------


def build_dashboard(
    rows: Sequence[DailySpending],
    *,
    bank: BankFilter,
    basis: DateBasis,
    banks: Sequence[str],
    month_span: Span,
    groups: dict[str, CategoryGroupRead],
) -> DashboardRead:
    """`rows` precisa vir em ordem de data (é como `load_spending` devolve)."""
    end = month_span.end
    by_bank = _group_by(rows, attrgetter("bank"))
    previous_span = _same_days(month_span, months_back=1)
    total = _total(rows, month_span)
    gross = _gross(rows, month_span)
    previous_total = _total(rows, previous_span)

    cumulative: list[Decimal] = []
    for amount in _daily(rows, month_span):
        cumulative.append((cumulative[-1] if cumulative else ZERO) + amount)

    return DashboardRead(
        bank=bank,
        basis=basis,
        period=PeriodRead(
            year=end.year,
            month=end.month,
            days_in_month=_last_day(end.year, end.month),
            today=end.day,
            is_partial=not _is_whole_month(month_span),
        ),
        month_spending=MonthSpendingRead(
            gross=gross,
            refunds=gross - total,
            total=total,
            average_per_day=_divide(total, month_span.days),
            delta_pct=_percent_change(total, previous_total),
            daily_cumulative=cumulative,
        ),
        banks_by_day=BanksByDayRead(
            average_per_day=_divide(total, month_span.days),
            # Compara as médias sem arredondar: os dois períodos podem ter tamanhos diferentes.
            delta_pct=_percent_change(total / month_span.days, previous_total / previous_span.days),
            series=[_bank_series(by_bank[name], name, month_span) for name in banks],
        ),
        categories=_categories(rows, by_bank, banks, month_span, groups),
        seasonality=SeasonalityRead(years=_years(rows, by_bank, banks, end)),
    )


def _bank_series(own: Sequence[DailySpending], bank: str, month_span: Span) -> BankSeriesRead:
    previous = []
    for months_back in range(1, PREVIOUS_MONTHS + 1):
        year, month = _shift_month(month_span.end.year, month_span.end.month, -months_back)
        previous.append(_daily(own, _month_span(year, month)))
    return BankSeriesRead(bank=bank, current=_daily(own, month_span), previous=previous)


def _categories(
    rows: Sequence[DailySpending],
    by_bank: dict[str, list[DailySpending]],
    banks: Sequence[str],
    month_span: Span,
    groups: dict[str, CategoryGroupRead],
) -> CategoriesRead:
    end = month_span.end
    week = Span(end - timedelta(days=6), end)  # os últimos 7 dias, não a semana do calendário
    # (período atual, período anterior equivalente)
    spans = {
        "week": (week, Span(week.start - timedelta(days=7), week.start - timedelta(days=1))),
        "month": (month_span, _same_days(month_span, months_back=1)),
        "year": (
            Span(date(end.year, 1, 1), end),
            Span(date(end.year - 1, 1, 1), _same_days(month_span, months_back=12).end),
        ),
    }

    def by_period(own: Sequence[DailySpending]) -> dict[str, Decimal]:
        return {key: _total(own, current) for key, (current, _previous) in spans.items()}

    by_category = _group_by(rows, attrgetter("category_id"))
    values = {category_id: by_period(own) for category_id, own in by_category.items()}
    month_gross = {cid: _gross(own, month_span) for cid, own in by_category.items()}
    shown = sorted(
        # Pelo bruto: categoria toda reembolsada continua aparecendo, com líquido zero.
        (cid for cid, own in by_category.items() if any(_gross(own, c) for c, _ in spans.values())),
        key=lambda cid: (-values[cid]["month"], -values[cid]["year"], cid),
    )
    # A categoria não tem um grupo acima dela, então cada uma é o seu próprio grupo no treemap,
    # com a mesma cor que tem no resto do app.
    shown_groups = [groups.get(cid, UNCATEGORIZED) for cid in shown]
    return CategoriesRead(
        groups=shown_groups,
        periods=[
            CategoryPeriodRead(
                key=key,
                total=_total(rows, current),
                previous_total=_total(rows, previous),
                delta_pct=_percent_change(_total(rows, current), _total(rows, previous)),
            )
            for key, (current, previous) in spans.items()
        ],
        items=[
            CategoryItemRead(
                id=group.id,
                name=group.name,
                group_id=group.id,
                values=PeriodValues(**values[cid]),
                month_gross=month_gross[cid],
                month_refunds=month_gross[cid] - values[cid]["month"],
            )
            for cid, group in zip(shown, shown_groups, strict=True)
        ],
        by_bank=[BankPeriodsRead(bank=name, **by_period(by_bank[name])) for name in banks],
    )


def _years(
    rows: Sequence[DailySpending],
    by_bank: dict[str, list[DailySpending]],
    banks: Sequence[str],
    end: date,
) -> list[YearRead]:
    """Do ano escolhido ao mais antigo com gastos, sempre como se hoje fosse `end`."""
    first_day = rows[0].day if rows else None
    first_year = min(first_day.year, end.year) if first_day else end.year
    return [
        _year(rows, by_bank, banks, year, end, first_day)
        for year in range(end.year, first_year - 1, -1)
    ]


def _year(
    rows: Sequence[DailySpending],
    by_bank: dict[str, list[DailySpending]],
    banks: Sequence[str],
    year: int,
    end: date,
    first_day: date | None,
) -> YearRead:
    last = end if year == end.year else date(year, 12, 31)
    span = Span(date(year, 1, 1), last)
    months = _monthly_totals(rows, span, first_day)
    total = _total(rows, span)
    average = _average(total, months)

    previous_end = _same_days(Span(date(last.year, last.month, 1), last), months_back=12).end
    previous_span = Span(date(year - 1, 1, 1), previous_end)
    previous_months = _monthly_totals(rows, previous_span, first_day)
    has_previous = any(month is not None for month in previous_months)
    previous_total = _total(rows, previous_span)

    return YearRead(
        year=year,
        months=months,
        total=total,
        monthly_average=average,
        total_delta_pct=_percent_change(total, previous_total),
        average_delta_pct=_percent_change(average, _average(previous_total, previous_months)),
        transaction_count=sum(row.count for row in _within(rows, span)),
        previous_total=previous_total if has_previous else None,
        by_bank=[BankTotalRead(bank=name, total=_total(by_bank[name], span)) for name in banks],
    )


def _monthly_totals(
    rows: Sequence[DailySpending], span: Span, first_day: date | None
) -> list[Decimal | None]:
    """12 posições. None = antes do primeiro gasto registrado ou depois do fim do período."""
    totals: list[Decimal | None] = []
    for month in range(1, 13):
        whole = _month_span(span.start.year, month)
        has_data = first_day is not None and whole.end >= first_day and whole.start <= span.end
        totals.append(
            _total(rows, Span(whole.start, min(whole.end, span.end))) if has_data else None
        )
    return totals


def _average(total: Decimal, months: Sequence[Decimal | None]) -> Decimal:
    with_data = sum(month is not None for month in months)
    return _divide(total, with_data) if with_data else ZERO
