"""Caixinhas: aportes, resgates, vínculo com os lançamentos de RDB e o resumo da tela.

Os lançamentos importados não dizem qual caixinha nem qual aporte foi resgatado. Por isso o app só
sugere os lançamentos de RDB, e quem diz de qual caixinha é cada um é o usuário. O resgate consome
os aportes mais antigos primeiro (FIFO), recalculado a cada leitura (ver `services/yields.py`).
"""

import uuid
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import Account, Investment, InvestmentMovement, Transaction
from app.schemas.investment import (
    InvestmentRead,
    InvestmentsRead,
    LotRead,
    MovementRead,
    PendingRead,
    RatesRead,
    Totals,
)
from app.services import cdi_rates, yields
from app.services.text import normalize_text

ZERO = Decimal("0.00")
TOTAL_FIELDS = ("principal", "gross", "earnings", "iof", "income_tax", "net")
_RDB_PREFIX = {"contribution": "APLICACAO RDB", "redemption": "RESGATE RDB"}


class InvestmentError(Exception):
    """O pedido não é válido. A mensagem é para o usuário."""


class LinkConflictError(InvestmentError):
    pass


def rdb_kind(bank_type: str | None, amount: Decimal) -> str | None:
    """Aporte ou resgate, pelo tipo que o banco informa e pelo sinal. Senão, `None`."""
    kind = "contribution" if amount < 0 else "redemption"
    return kind if normalize_text(bank_type or "").startswith(_RDB_PREFIX[kind]) else None


def create(session: Session, *, name: str, cdi_percent: Decimal) -> Investment:
    investment = Investment(name=name, cdi_percent=cdi_percent)
    session.add(investment)
    session.commit()
    return investment


def update(session: Session, investment: Investment, *, name: str, cdi_percent: Decimal) -> None:
    investment.name = name
    investment.cdi_percent = cdi_percent
    session.commit()


def delete(session: Session, investment: Investment) -> None:
    session.delete(investment)
    session.commit()


def add_movement(
    session: Session,
    investment: Investment,
    *,
    kind: str,
    transaction_id: uuid.UUID | None,
    day: date | None,
    amount: Decimal | None,
    closes_all: bool,
    today: date,
) -> InvestmentMovement:
    if transaction_id is not None:
        day, amount = _from_transaction(session, transaction_id, kind)
    elif day is None or amount is None:
        raise InvestmentError("Informe a data e o valor.")
    if day > today:
        raise InvestmentError("A data não pode ser no futuro.")
    movement = InvestmentMovement(
        kind=kind,
        date=day,
        amount=amount,
        closes_all=closes_all and kind == "redemption",
        transaction_id=transaction_id,
    )
    investment.movements.append(movement)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise LinkConflictError("Este lançamento já está em uma caixinha.") from None
    return movement


def _from_transaction(
    session: Session, transaction_id: uuid.UUID, kind: str
) -> tuple[date, Decimal]:
    transaction = session.get(Transaction, transaction_id)
    if transaction is None:
        raise LinkConflictError("Este lançamento não existe mais. Atualize a página.")
    account = session.get(Account, transaction.account_id)
    if account.type != "checking" or rdb_kind(transaction.bank_type, transaction.amount) != kind:
        label = "aplicação" if kind == "contribution" else "resgate"
        raise InvestmentError(f"Este lançamento não é uma {label} RDB da conta corrente.")
    used = select(InvestmentMovement.id).where(InvestmentMovement.transaction_id == transaction_id)
    if session.scalar(used):
        raise LinkConflictError("Este lançamento já está em uma caixinha.")
    return transaction.date, abs(transaction.amount)


def remove_movement(session: Session, investment: Investment, movement_id: uuid.UUID) -> None:
    movement = next((m for m in investment.movements if m.id == movement_id), None)
    if movement is None:
        raise LookupError("Movimento não encontrado.")
    investment.movements.remove(movement)
    session.commit()


def rates_needed_since(session: Session, today: date) -> date:
    """Do movimento mais antigo em diante; no mínimo o último mês, para mostrar a taxa atual."""
    oldest = session.scalar(
        select(InvestmentMovement.date).order_by(InvestmentMovement.date).limit(1)
    )
    recent = today - timedelta(days=30)
    return min(oldest, recent) if oldest else recent


def _pending(session: Session) -> list[PendingRead]:
    linked = select(InvestmentMovement.transaction_id).where(
        InvestmentMovement.transaction_id.is_not(None)
    )
    rows = session.execute(
        select(Transaction, Account.name)
        .join(Account, Account.id == Transaction.account_id)
        .where(
            Account.type == "checking",
            or_(*(Transaction.search_text.contains(p) for p in _RDB_PREFIX.values())),
            Transaction.id.not_in(linked),
        )
        .order_by(Transaction.date, Transaction.created_at)
    )
    return [
        PendingRead(
            transaction_id=transaction.id,
            kind=kind,
            date=transaction.date,
            amount=abs(transaction.amount),
            bank_type=transaction.bank_type,
            account_name=account_name,
        )
        for transaction, account_name in rows
        if (kind := rdb_kind(transaction.bank_type, transaction.amount))
    ]


def _summary(
    investment: Investment, rates: yields.Rates, covered: date | None, today: date
) -> InvestmentRead:
    movements = investment.movements  # por data e ordem de registro (ver o relationship)
    ordered = list(enumerate(movements))
    replay = yields.replay(
        [yields.Lot(m.id, m.date, m.amount, i) for i, m in ordered if m.kind == "contribution"],
        [
            yields.Redemption(m.id, m.date, m.amount, m.closes_all, i)
            for i, m in ordered
            if m.kind == "redemption"
        ],
        rates,
        investment.cdi_percent,
    )
    lots = []
    totals = dict.fromkeys(TOTAL_FIELDS, ZERO)
    for lot in replay.remaining:
        value = yields.value(lot.principal, lot.date, today, rates, investment.cdi_percent)
        for field in TOTAL_FIELDS:
            totals[field] += getattr(value, field)
        lots.append(
            LotRead(
                date=lot.date,
                days=value.days,
                principal=value.principal,
                gross=value.gross,
                iof=value.iof,
                income_tax=value.income_tax,
                income_tax_percent=f"{(yields.income_tax_rate(value.days) * 100).normalize():f}",
                net=value.net,
            )
        )
    oldest = min((m.date for m in movements), default=None)
    return InvestmentRead(
        id=investment.id,
        name=investment.name,
        cdi_percent=investment.cdi_percent,
        missing_rates=oldest is not None
        and (
            not rates
            or covered is None
            or covered > oldest
            or any(m.kind == "contribution" and rates[-1][0] < m.date < today for m in movements)
        ),
        lots=lots,
        movements=[
            MovementRead(
                id=m.id,
                kind=m.kind,
                date=m.date,
                amount=m.amount,
                closes_all=m.closes_all,
                linked=m.transaction_id is not None,
                shortfall=replay.shortfalls.get(m.id),
            )
            for m in movements
        ],
        **totals,
    )


def overview(session: Session, today: date) -> InvestmentsRead:
    rates = cdi_rates.stored_rates(session, cdi_rates.DAILY)
    covered = cdi_rates.covered_from(session, cdi_rates.DAILY)
    investments = session.scalars(
        select(Investment)
        .options(selectinload(Investment.movements))
        .order_by(Investment.created_at, Investment.name)
    )
    items = [_summary(investment, rates, covered, today) for investment in investments]
    annual = cdi_rates.latest_rate(session, cdi_rates.ANNUAL)
    return InvestmentsRead(
        totals=Totals(
            **{field: sum((getattr(i, field) for i in items), ZERO) for field in TOTAL_FIELDS}
        ),
        items=items,
        pending=_pending(session),
        rates=RatesRead(
            last_date=rates[-1][0] if rates else None,
            annual_rate=f"{annual.value:.2f}" if annual else None,
            annual_rate_date=annual.date if annual else None,
        ),
    )
