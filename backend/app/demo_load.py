"""Grava os dados do modo demo pelo mesmo caminho de uma importação feita na tela."""

import uuid
from datetime import date

from sqlalchemy.orm import Session

from app.demo_data import CLOSING_DAY, DUE_DAY, demo_files
from app.models import Account
from app.seed import seed_defaults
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
    return imported
