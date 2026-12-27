"""Editar e excluir contas sem deixar lançamentos órfãos ou com data de caixa desatualizada."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Account, ImportLog, Transaction
from app.schemas.account import AccountCreate, AccountUpdate
from app.services.card_cycle import effective_date_for


class AccountInUseError(Exception):
    """A mudança estragaria lançamentos já importados. A mensagem é para o usuário."""


def count_transactions(session: Session) -> dict[uuid.UUID, int]:
    """Quantos lançamentos cada conta tem (contas vazias não aparecem)."""
    query = select(Transaction.account_id, func.count()).group_by(Transaction.account_id)
    return {account_id: count for account_id, count in session.execute(query)}


def update_account(session: Session, account: Account, data: AccountUpdate) -> int:
    """Aplica a mudança e devolve quantos lançamentos tiveram a data de caixa refeita.

    Levanta `ValidationError` (Pydantic) se o resultado não for uma conta válida.
    """
    changes = data.model_dump(exclude_unset=True, exclude={"recalculate_effective_dates"})
    fields = ("name", "type", "institution", "closing_day", "due_day")
    current = {field: getattr(account, field) for field in fields}
    final = AccountCreate.model_validate(current | changes).model_dump()

    if final["type"] != account.type:
        in_use = count_transactions(session).get(account.id, 0)
        if in_use:
            raise AccountInUseError(
                f"Esta conta tem {in_use} lançamento(s), então o tipo não pode mudar: cada tipo "
                "aceita um formato de arquivo diferente. Crie outra conta."
            )
    days_changed = (final["closing_day"], final["due_day"]) != (
        account.closing_day,
        account.due_day,
    )
    for field, value in final.items():
        setattr(account, field, value)

    recalculated = 0
    if days_changed and data.recalculate_effective_dates:
        recalculated = _recalculate_effective_dates(session, account)
    session.commit()
    return recalculated


def _recalculate_effective_dates(session: Session, account: Account) -> int:
    changed = 0
    for transaction in session.scalars(
        select(Transaction).where(Transaction.account_id == account.id)
    ):
        effective_date = effective_date_for(
            account.type, transaction.date, account.closing_day, account.due_day
        )
        if effective_date != transaction.effective_date:
            transaction.effective_date = effective_date
            changed += 1
    return changed


def delete_account(session: Session, account: Account) -> None:
    """Só exclui conta vazia: os lançamentos saem desfazendo as importações, que é reversível."""
    transactions = count_transactions(session).get(account.id, 0)
    imports = session.scalar(
        select(func.count()).select_from(ImportLog).where(ImportLog.account_id == account.id)
    )
    if transactions or imports:
        raise AccountInUseError(
            f"Esta conta tem {transactions} lançamento(s) em {imports} importação(ões). "
            "Desfaça as importações dela em Importar antes de excluir."
        )
    try:
        session.delete(account)
        session.commit()
    except IntegrityError:  # uma importação entrou entre a contagem e a exclusão
        session.rollback()
        raise AccountInUseError("Esta conta acabou de receber lançamentos.") from None
