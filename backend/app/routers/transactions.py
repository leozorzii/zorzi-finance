import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Category, Transaction
from app.models.category import EXCLUDED_KINDS
from app.schemas.transaction import (
    TransactionCategoryUpdate,
    TransactionList,
    TransactionNoteUpdate,
    TransactionRead,
)

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("", response_model=TransactionList)
def list_transactions(
    account_id: uuid.UUID | None = None,
    category_id: uuid.UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    q: str | None = None,
    exclude_from_reports: bool | None = None,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_session),
) -> TransactionList:
    filters = []
    if account_id:
        filters.append(Transaction.account_id == account_id)
    if category_id:
        filters.append(Transaction.category_id == category_id)
    if date_from:
        filters.append(Transaction.date >= date_from)
    if date_to:
        filters.append(Transaction.date <= date_to)
    if exclude_from_reports is not None:
        # true = só os lançamentos fora dos relatórios; false = só os que entram neles.
        filters.append(Transaction.exclude_from_reports == exclude_from_reports)
    if q and q.strip():
        # Busca no texto original do banco, no tipo e na nota do usuário.
        pattern = f"%{q.strip()}%"
        filters.append(
            or_(
                Transaction.description.ilike(pattern),
                Transaction.bank_type.ilike(pattern),
                Transaction.note.ilike(pattern),
            )
        )

    total = session.scalar(select(func.count()).select_from(Transaction).where(*filters))
    items = session.scalars(
        select(Transaction)
        .where(*filters)
        .order_by(Transaction.date.desc(), Transaction.created_at.desc())
        .limit(limit)
        .offset(offset)
    )
    return TransactionList(items=[TransactionRead.model_validate(t) for t in items], total=total)


@router.patch("/{transaction_id}/category", response_model=TransactionRead)
def update_category(
    transaction_id: uuid.UUID,
    data: TransactionCategoryUpdate,
    session: Session = Depends(get_session),
) -> Transaction:
    transaction = session.get(Transaction, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")
    category = None
    if data.category_id is not None:
        category = session.get(Category, data.category_id)
        if category is None:
            raise HTTPException(status_code=422, detail="Categoria inexistente.")
    transaction.category_id = data.category_id
    if category is not None:
        # Transferência, investimento e "a confirmar" ficam fora dos relatórios; o resto entra.
        transaction.exclude_from_reports = category.kind in EXCLUDED_KINDS
    session.commit()
    return transaction


@router.patch("/{transaction_id}/note", response_model=TransactionRead)
def update_note(
    transaction_id: uuid.UUID,
    data: TransactionNoteUpdate,
    session: Session = Depends(get_session),
) -> Transaction:
    """Anotação do usuário. Não toca em `description`, que é o texto original do banco."""
    transaction = session.get(Transaction, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")
    transaction.note = (data.note or "").strip() or None
    session.commit()
    return transaction
