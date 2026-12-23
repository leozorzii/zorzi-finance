import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Account, ImportLog, Transaction
from app.schemas.account import AccountCreate, AccountRead

router = APIRouter(prefix="/accounts", tags=["accounts"])


@router.get("", response_model=list[AccountRead])
def list_accounts(session: Session = Depends(get_session)) -> list[Account]:
    return list(session.scalars(select(Account).order_by(Account.name)))


@router.post("", response_model=AccountRead, status_code=status.HTTP_201_CREATED)
def create_account(data: AccountCreate, session: Session = Depends(get_session)) -> Account:
    account = Account(**data.model_dump())
    session.add(account)
    session.commit()
    return account


def _find(session: Session, account_id: uuid.UUID) -> Account:
    account = session.get(Account, account_id)
    if account is None:
        raise HTTPException(404, "Conta não encontrada.")
    return account


def _has_history(session: Session, account_id: uuid.UUID) -> bool:
    return any(
        session.scalar(select(model.id).where(model.account_id == account_id).limit(1))
        for model in (ImportLog, Transaction)
    )


@router.put("/{account_id}", response_model=AccountRead)
def edit_account(
    account_id: uuid.UUID, data: AccountCreate, session: Session = Depends(get_session)
) -> Account:
    account = _find(session, account_id)
    if any(
        getattr(account, key) != getattr(data, key)
        for key in ("type", "institution", "closing_day", "due_day")
    ) and _has_history(session, account_id):
        raise HTTPException(
            409,
            "Com histórico, só o nome pode mudar. Desfaça as importações primeiro.",
        )
    for key, value in data.model_dump().items():
        setattr(account, key, value)
    session.commit()
    return account


@router.delete("/{account_id}")
def delete_account(account_id: uuid.UUID, session: Session = Depends(get_session)) -> dict:
    account = _find(session, account_id)
    if _has_history(session, account_id):
        raise HTTPException(
            409, "A conta tem histórico. Desfaça as importações antes de excluí-la."
        )
    session.delete(account)
    session.commit()
    return {"deleted": True}
