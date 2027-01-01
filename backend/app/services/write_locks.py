"""Reservar linhas antes de lê-las, para duas gravações não se atropelarem.

O SQLite ignora `FOR UPDATE`. Uma escrita que não muda nada, feita antes da leitura, funciona nos
dois bancos: a outra gravação espera o `commit` desta e só então lê, já com o valor novo. É o
mesmo recurso de `goals.lock_goal`.
"""

import uuid
from collections.abc import Collection

from sqlalchemy import Select, update
from sqlalchemy.orm import Session

from app.models import RuleRun, Transaction


def lock_transactions(session: Session, ids: Collection[uuid.UUID] | Select) -> None:
    session.execute(
        update(Transaction)
        .where(Transaction.id.in_(ids))
        .values(category_id=Transaction.category_id)
        .execution_options(synchronize_session=False)
    )


def lock_rule_run(session: Session, run_id: uuid.UUID) -> bool:
    """`False` se a aplicação não existe (mais)."""
    result = session.execute(
        update(RuleRun)
        .where(RuleRun.id == run_id)
        .values(created_at=RuleRun.created_at)
        .execution_options(synchronize_session=False)
    )
    return result.rowcount == 1
