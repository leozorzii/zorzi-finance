import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Account
from app.schemas.account import AccountCreate, AccountRead, AccountUpdate, AccountUpdateRead
from app.services.accounts import (
    AccountInUseError,
    count_transactions,
    delete_account,
    update_account,
)

router = APIRouter(prefix="/accounts", tags=["accounts"])


def _get_account(session: Session, account_id: uuid.UUID) -> Account:
    account = session.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="Conta não encontrada.")
    return account


def _to_read(account: Account, transaction_count: int) -> AccountRead:
    return AccountRead(
        id=account.id,
        name=account.name,
        type=account.type,
        institution=account.institution,
        closing_day=account.closing_day,
        due_day=account.due_day,
        transaction_count=transaction_count,
    )


@router.get("", response_model=list[AccountRead])
def list_accounts(session: Session = Depends(get_session)) -> list[AccountRead]:
    counts = count_transactions(session)
    accounts = session.scalars(select(Account).order_by(Account.name, Account.created_at))
    return [_to_read(account, counts.get(account.id, 0)) for account in accounts]


@router.post("", response_model=AccountRead, status_code=status.HTTP_201_CREATED)
def create_account(data: AccountCreate, session: Session = Depends(get_session)) -> AccountRead:
    account = Account(**data.model_dump())
    session.add(account)
    session.commit()
    return _to_read(account, 0)


@router.patch("/{account_id}", response_model=AccountUpdateRead)
def patch_account(
    account_id: uuid.UUID, data: AccountUpdate, session: Session = Depends(get_session)
) -> AccountUpdateRead:
    """Edita a conta. Mudar os dias do cartão refaz a data de caixa dos lançamentos dela."""
    account = _get_account(session, account_id)
    try:
        recalculated = update_account(session, account, data)
    except ValidationError as error:
        message = error.errors()[0]["msg"].removeprefix("Value error, ")
        raise HTTPException(status_code=422, detail=message) from None
    except AccountInUseError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    read = _to_read(account, count_transactions(session).get(account.id, 0))
    return AccountUpdateRead(**read.model_dump(), recalculated=recalculated)


@router.delete("/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_account(account_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    """Exclui uma conta vazia. Com lançamentos, responde 409 e não apaga nada."""
    try:
        delete_account(session, _get_account(session, account_id))
    except AccountInUseError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
