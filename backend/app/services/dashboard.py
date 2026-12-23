"""Gastos na data da compra ou no caixa, sempre com valores positivos em Decimal."""

from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Literal
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction

Basis = Literal["date", "effective_date"]
Bank = Literal["all", "nubank", "inter"]
ZERO = Decimal("0.00")


def local_today() -> date:
    return datetime.now(ZoneInfo("America/Sao_Paulo")).date()


def money(value: Decimal) -> str:
    return str(value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP))


def delta(value: Decimal, previous: Decimal) -> str | None:
    return money(100 * (value - previous) / previous) if previous else None


def days(month: date) -> int:
    return monthrange(month.year, month.month)[1]


def previous_month(month: date) -> date:
    return (month.replace(day=1) - timedelta(days=1)).replace(day=1)


@dataclass(frozen=True)
class Expense:
    day: date
    bank: str
    category_id: str
    name: str
    color: str | None
    value: Decimal


def expense_query(basis: Basis, bank: Bank, start: date, end: date):
    day = Transaction.date if basis == "date" else Transaction.effective_date
    query = (
        select(
            day, Account.institution, Category.id, Category.name, Category.color, Transaction.amount
        )
        .select_from(Transaction)
        .join(Account, Transaction.account_id == Account.id)
        .outerjoin(Category, Transaction.category_id == Category.id)
        .where(
            day.between(start, end),
            Transaction.amount < 0,
            Transaction.exclude_from_reports.is_(False),
            (Category.kind == "expense") | Transaction.category_id.is_(None),
        )
    )
    if bank != "all":
        query = query.where(Account.institution == bank)
    return query


def total(rows: list[Expense]) -> Decimal:
    return sum((r.value for r in rows), ZERO)


def category_data(rows: list[Expense], banks: list[str], month: date, end: date) -> dict:
    week = end - timedelta(days=end.weekday())
    prior = previous_month(month)
    prior_day = days(prior) if end.day == days(month) else min(end.day, days(prior))
    last_year = month.replace(year=month.year - 1)
    last_day = days(last_year) if end.day == days(month) else min(end.day, days(last_year))
    windows = {
        "month": (month, prior, prior.replace(day=prior_day)),
        "week": (week, week - timedelta(days=7), end - timedelta(days=7)),
        "year": (
            month.replace(month=1),
            last_year.replace(month=1),
            last_year.replace(day=last_day),
        ),
    }
    groups = {}
    items = {}
    by_bank = {b: {"bank": b} for b in banks}
    periods = []
    for key, (start, previous, until) in windows.items():
        current = [r for r in rows if start <= r.day <= end]
        before = total([r for r in rows if previous <= r.day <= until])
        amount = total(current)
        periods.append(
            {
                "key": key,
                "total": money(amount),
                "previous_total": money(before),
                "delta_pct": delta(amount, before),
            }
        )
        values = defaultdict(lambda: ZERO)
        for row in current:
            cid = row.category_id
            groups[cid] = {"id": cid, "name": row.name, "color_token": row.color}
            items.setdefault(
                cid,
                {
                    "id": cid,
                    "name": row.name,
                    "group_id": cid,
                    "values": dict.fromkeys(windows, "0.00"),
                },
            )
            values[cid] += row.value
        for cid, value in values.items():
            items[cid]["values"][key] = money(value)
        for b in banks:
            by_bank[b][key] = money(total([r for r in current if r.bank == b]))
    return {
        "groups": list(groups.values()),
        "items": list(items.values()),
        "periods": periods,
        "by_bank": list(by_bank.values()),
    }


def seasonality(rows: list[Expense], banks: list[str], end: date) -> dict:
    years = []
    for year in (end.year, end.year - 1):
        count = end.month if year == end.year else 12
        current = [r for r in rows if r.day.year == year]
        compared = [r for r in rows if r.day.year == year - 1 and r.day.month <= count]
        if year == end.year:
            previous = end.replace(year=year - 1, day=1)
            cutoff = days(previous) if end.day == days(end) else min(days(previous), end.day)
            compared = [r for r in compared if r.day <= previous.replace(day=cutoff)]
        value, before = total(current), total(compared)
        months = [
            money(total([r for r in current if r.day.month == m])) if m <= count else None
            for m in range(1, 13)
        ]
        years.append(
            {
                "year": year,
                "months": months,
                "total": money(value),
                "monthly_average": money(value / count),
                "transaction_count": len(current),
                "previous_total": money(before) if compared else None,
                "total_delta_pct": delta(value, before),
                "average_delta_pct": delta(value, before),
                "by_bank": [
                    {"bank": b, "total": money(total([r for r in current if r.bank == b]))}
                    for b in banks
                ],
            }
        )
    return {"years": years}


def dashboard(session: Session, bank: Bank, month: date, basis: Basis, today: date) -> dict:
    end = min(today, month.replace(day=days(month)))
    start = month.replace(year=month.year - 2, month=1)
    # O driver converte cada NUMERIC para Decimal antes de somar, inclusive no SQLite.
    rows = [
        Expense(
            day, institution, str(cid) if cid else "none", name or "Sem categoria", color, -amount
        )
        for day, institution, cid, name, color, amount in session.execute(
            expense_query(basis, bank, start, end)
        )
    ]
    banks = [bank] if bank != "all" else ["nubank", "inter"]
    if any(r.bank == "other" for r in rows):
        banks.append("other")
    current_days = max(0, (end - month).days + 1)
    daily = defaultdict(lambda: ZERO)
    for row in rows:
        daily[row.bank, row.day] += row.value

    def series(b: str, first: date, count: int) -> list[str]:
        return [money(daily[b, first.replace(day=i)]) for i in range(1, count + 1)]

    prior = previous_month(month)
    previous = [prior, previous_month(prior)]
    series_by_bank = [
        {
            "bank": b,
            "current": series(b, month, current_days),
            "previous": [series(b, m, days(m)) for m in previous],
        }
        for b in banks
    ]
    spent = ZERO
    cumulative = []
    for i in range(1, current_days + 1):
        spent += sum((daily[b, month.replace(day=i)] for b in banks), ZERO)
        cumulative.append(money(spent))
    categories = category_data(rows, banks, month, end)
    before = Decimal(categories["periods"][0]["previous_total"])
    average = spent / max(1, current_days)
    prior_days = days(prior) if current_days == days(month) else min(current_days, days(prior))
    return {
        "bank": bank,
        "basis": basis,
        "currency": "BRL",
        "period": {
            "year": month.year,
            "month": month.month,
            "days_in_month": days(month),
            "today": current_days,
        },
        "month_spending": {
            "total": money(spent),
            "average_per_day": money(average),
            "delta_pct": delta(spent, before),
            "daily_cumulative": cumulative,
        },
        "banks_by_day": {
            "average_per_day": money(average),
            "delta_pct": delta(average, before / max(1, prior_days)),
            "series": series_by_bank,
        },
        "categories": categories,
        "seasonality": seasonality(rows, banks, end),
    }
