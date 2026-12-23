import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.importers.nubank_card import BILL_PAYMENT_TITLE
from app.importers.nubank_statement import BILL_PAYMENT_TYPE
from app.models import Category, Transaction
from app.models.category import EXCLUDED_KINDS
from app.schemas.transaction import (
    TransactionCategoryUpdate,
    TransactionList,
    TransactionNoteUpdate,
    TransactionRead,
)
from app.services.text import normalize_text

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
    order = (Transaction.date.desc(), Transaction.created_at.desc(), Transaction.id.desc())
    if q and q.strip():
        # SQLite e Postgres divergem no tratamento de acentos. Compare como texto literal
        # em lotes e guarde só os IDs da página pedida. Nunca pagine antes da busca.
        needle = normalize_text(q)
        candidates = (
            select(Transaction.id, Transaction.description, Transaction.bank_type, Transaction.note)
            .where(*filters)
            .order_by(*order)
            .execution_options(yield_per=500)
        )
        page_ids = []
        total = 0
        for tid, description, bank_type, note in session.execute(candidates):
            if any(
                needle in normalize_text(field) for field in (description, bank_type, note) if field
            ):
                if offset <= total < offset + limit:
                    page_ids.append(tid)
                total += 1
        page = select(Transaction).where(Transaction.id.in_(page_ids)).order_by(*order)
        return TransactionList(
            items=[TransactionRead.model_validate(t) for t in session.scalars(page)], total=total
        )

    total = session.scalar(select(func.count()).select_from(Transaction).where(*filters))
    items = session.scalars(
        select(Transaction).where(*filters).order_by(*order).limit(limit).offset(offset)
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
    # O pagamento continua sendo uma transferência, mesmo ao remover a categoria.
    payment = transaction.source == "csv" and (
        normalize_text(transaction.bank_type or "") == BILL_PAYMENT_TYPE
        or (
            transaction.bank_type is None
            and normalize_text(transaction.description).startswith(BILL_PAYMENT_TITLE)
        )
    )
    transaction.exclude_from_reports = payment or (
        category is not None and category.kind in EXCLUDED_KINDS
    )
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
