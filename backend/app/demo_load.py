"""Grava os dados do modo demo pelo mesmo caminho de uma importação feita na tela."""

import uuid
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.demo_data import CLOSING_DAY, DUE_DAY, demo_files, first_day_of_window
from app.models import Account, Category
from app.seed import seed_defaults
from app.services import goals as goals_service
from app.services.importing import confirm_import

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


def _load_goals(session: Session, today: date) -> None:
    """Metas fictícias desde o primeiro mês da demo, para haver histórico."""
    categories = {c.name: c.id for c in session.scalars(select(Category))}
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
    return imported
