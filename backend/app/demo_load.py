"""Grava os dados do modo demo pelo mesmo caminho de uma importação feita na tela."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.demo_data import CLOSING_DAY, DUE_DAY, demo_files, first_day_of_window
from app.demo_meals import load_meals
from app.demo_workouts import load_workouts
from app.models import (
    Account,
    Category,
    CdiCoverage,
    CdiRate,
    FixedExpense,
    Investment,
    User,
)
from app.seed import seed_defaults
from app.services import fixed_expenses as fixed_service
from app.services import goals as goals_service
from app.services import investments as investments_service
from app.services import passwords
from app.services.cdi_rates import ANNUAL, DAILY
from app.services.importing import confirm_import

# Login da demo: fictício de propósito e mostrado no terminal. Nunca é o do app de verdade.
DEMO_USER = "demo"
DEMO_LOGIN_TEXT = "frase ficticia da demo"

# Ids fixos: a deduplicação do cartão inclui o id da conta, e é por eles que o comando reconhece
# um banco de demonstração (ver `app/demo.py`).
DEMO_ACCOUNTS = {
    "checking": {
        "id": uuid.UUID("de300000-0000-4000-8000-000000000001"),
        "name": "Conta Nubank (demo)",
        "type": "checking",
    },
    "card": {
        "id": uuid.UUID("de300000-0000-4000-8000-000000000002"),
        "name": "Cartão Nubank (demo)",
        "type": "credit_card",
        "closing_day": CLOSING_DAY,
        "due_day": DUE_DAY,
    },
}


# (tipo, período, categoria, valores). Cada valor é (meses depois do início, valor), então a demo
# mostra também uma meta que mudou no meio do caminho.
_DEMO_GOALS = [
    ("total", "month", None, [(0, "3000.00")]),
    ("saving", "month", None, [(0, "400.00")]),
    ("category", "month", "Alimentação", [(0, "600.00")]),
    ("category", "month", "Transporte por app", [(0, "150.00"), (3, "120.00")]),
    ("category", "week", "Delivery", [(0, "90.00")]),
]


def _default_category_ids(session: Session) -> dict[str, uuid.UUID]:
    """Pelo nome original: renomear uma categoria na demo não quebra a próxima carga."""
    query = select(Category).where(Category.seed_key.is_not(None))
    return {c.seed_key: c.id for c in session.scalars(query)}


def _load_goals(session: Session, today: date) -> None:
    """Metas fictícias desde o primeiro mês da demo, para haver histórico."""
    categories = _default_category_ids(session)
    start = first_day_of_window(today)
    for kind, period, name, values in _DEMO_GOALS:
        category_id = categories[name] if name else None
        if goals_service.find_goal(session, kind, period, category_id):
            continue
        goal = goals_service.create_goal(
            session,
            kind=kind,
            period=period,
            category_id=category_id,
            amount=Decimal(values[0][1]),
            starts_on=start,
        )
        for months, amount in values[1:]:
            index = start.year * 12 + start.month - 1 + months
            goals_service.set_amount(goal, Decimal(amount), date(index // 12, index % 12 + 1, 1))
        session.commit()


# (nome, categoria, valor previsto, dia de vencimento, como os meses foram pagos)
_DEMO_FIXED = [
    ("Academia", "Saúde", "99.90", 10, "linked"),  # o extrato da demo tem o débito
    ("Internet", "Outros", "109.90", 12, "suggested"),  # o mês atual fica para confirmar
    ("Plano de celular", "Outros", "49.90", 31, "manual"),  # sem lançamento no extrato
]


def _load_fixed_expenses(session: Session, today: date) -> None:
    """Gastos fixos fictícios, pagos nos meses passados. Só mexe no que acabou de criar."""
    categories = _default_category_ids(session)
    existing = set(session.scalars(select(FixedExpense.name)))
    start = first_day_of_window(today)
    for name, category, amount, due_day, paid_how in _DEMO_FIXED:
        if name in existing:
            continue
        expense = fixed_service.create(
            session,
            name=name,
            category_id=categories[category],
            amount=Decimal(amount),
            due_day=due_day,
            starts_on=start,
        )
        month = start
        while month <= today:
            current = (month.year, month.month) == (today.year, today.month)
            if paid_how == "manual" and not current:
                fixed_service.mark_paid(
                    session, expense, month, paid_on=None, amount=None, today=today
                )
            elif paid_how == "linked" or (paid_how == "suggested" and not current):
                items = fixed_service.list_month(session, month=month, today=today).items
                found = next(i for i in items if i.expense_id == expense.id).suggestions
                if found:  # no começo do mês o débito pode ainda não ter acontecido
                    fixed_service.link(session, expense, month, found[0].id, today=today)
            month = date(month.year + month.month // 12, month.month % 12 + 1, 1)


_DEMO_BOX = "Reserva de emergência (demo)"
# Taxas FICTÍCIAS e constantes: (série, valor).
_DEMO_RATES = [(DAILY, "0.050000"), (ANNUAL, "13.42")]


def _load_investments(session: Session, today: date) -> None:
    """Uma caixinha com um aporte antigo (outra faixa de IR) e os RDB do extrato da demo.

    A aplicação mais recente fica sem vínculo, para a tela mostrar a confirmação.
    """
    old_day = first_day_of_window(today) - timedelta(days=400)
    start = old_day - timedelta(days=10)
    # Refeito a cada carga: rodando outro dia, as taxas avançam junto.
    for series, value in _DEMO_RATES:
        known = set(session.scalars(select(CdiRate.date).where(CdiRate.series == series)))
        day = start
        while day < today:
            if day.weekday() < 5 and day not in known:
                session.add(CdiRate(series=series, date=day, value=Decimal(value)))
            day += timedelta(days=1)
        if session.get(CdiCoverage, series) is None:
            session.add(CdiCoverage(series=series, covered_from=start))
    session.commit()

    if session.scalar(select(Investment).where(Investment.name == _DEMO_BOX)):
        return
    box = investments_service.create(session, name=_DEMO_BOX, cdi_percent=Decimal("100"))
    investments_service.add_movement(
        session,
        box,
        kind="contribution",
        transaction_id=None,
        day=old_day,
        amount=Decimal("2000.00"),
        closes_all=False,
        today=today,
    )
    pending = investments_service.overview(session, today).pending
    newest = max(
        (p for p in pending if p.kind == "contribution"), key=lambda p: p.date, default=None
    )
    for item in pending:
        if item is newest:
            continue
        investments_service.add_movement(
            session,
            box,
            kind=item.kind,
            transaction_id=item.transaction_id,
            day=None,
            amount=None,
            closes_all=False,
            today=today,
        )


def _ensure_demo_user(session: Session) -> None:
    """Cria o usuário da demo, ou devolve ao que o terminal mostra se alguém o mudou na tela."""
    user = session.scalars(select(User)).first()
    if user and (
        user.name != DEMO_USER  # o usuário de outra pessoa nunca é tomado
        or passwords.verify_password(DEMO_LOGIN_TEXT, user.password_hash)
    ):
        return
    if user is None:
        user = User()
        session.add(user)
    user.name, user.password_hash = DEMO_USER, passwords.hash_password(DEMO_LOGIN_TEXT)
    session.commit()


def load_demo(session: Session, today: date) -> int:
    """Cria o que falta e devolve quantos lançamentos novos entraram. Idempotente."""
    seed_defaults(session)  # categorias e regras padrão, sem dados pessoais

    accounts = {}
    for key, fields in DEMO_ACCOUNTS.items():
        account = session.get(Account, fields["id"])
        if account is None:
            account = Account(institution="nubank", **fields)
            session.add(account)
        accounts[key] = account
    session.commit()

    imported = 0
    for file in demo_files(today):
        result = confirm_import(
            session, accounts[file.account], file.filename, file.content, category_overrides={}
        )
        imported += result.imported
    _load_goals(session, today)
    _load_fixed_expenses(session, today)
    _load_investments(session, today)
    load_workouts(session, today)
    load_meals(session, today)
    _ensure_demo_user(session)
    return imported
