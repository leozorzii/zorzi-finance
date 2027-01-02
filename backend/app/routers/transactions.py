import uuid
from datetime import date
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Category, Transaction
from app.schemas.dashboard import DateBasis
from app.schemas.transaction import (
    TransactionCategoryUpdate,
    TransactionList,
    TransactionNoteUpdate,
    TransactionRead,
)
from app.services.dashboard import amount_in_cents, day_column
from app.services.reports_scope import is_bill_payment, is_excluded_from_reports
from app.services.text import normalize_text
from app.services.write_locks import lock_transactions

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
    basis: DateBasis = "date",
    session: Session = Depends(get_session),
) -> TransactionList:
    # A visão escolhida vale tanto para o intervalo quanto para a ordem da lista.
    day = day_column(basis)
    filters = []
    if account_id:
        filters.append(Transaction.account_id == account_id)
    if category_id:
        filters.append(Transaction.category_id == category_id)
    if date_from:
        filters.append(day >= date_from)
    if date_to:
        filters.append(day <= date_to)
    if exclude_from_reports is not None:
        # true = só os lançamentos fora dos relatórios; false = só os que entram neles.
        filters.append(Transaction.exclude_from_reports == exclude_from_reports)
    if q and q.strip():
        # `search_text` já junta descrição, tipo e nota sem acento e em maiúsculas; a busca
        # recebe o mesmo tratamento. `autoescape` faz % e _ valerem como texto comum.
        filters.append(Transaction.search_text.contains(normalize_text(q), autoescape=True))

    # Contagem e somas saem da mesma consulta, sem página: valem para tudo o que o filtro encontra.
    # Em centavos inteiros, porque o SQLite guarda NUMERIC como ponto flutuante.
    cents = amount_in_cents(Transaction.amount)
    total, cents_in, cents_out = session.execute(
        select(
            func.count(),
            func.sum(case((Transaction.amount > 0, cents), else_=0)),
            func.sum(case((Transaction.amount < 0, cents), else_=0)),
        )
        .select_from(Transaction)
        .where(*filters)
    ).one()
    items = session.scalars(
        select(Transaction)
        .where(*filters)
        # Na data de caixa, a fatura inteira cai no mesmo dia: a data da compra ordena dentro
        # dela. O id no fim desempata de vez, para a paginação não repetir nem pular linhas.
        .order_by(
            day.desc(),
            Transaction.date.desc(),
            Transaction.created_at.desc(),
            Transaction.id.desc(),
        )
        .limit(limit)
        .offset(offset)
    )
    return TransactionList(
        items=[TransactionRead.model_validate(t) for t in items],
        total=total,
        total_in=_money(cents_in),
        total_out=_money(cents_out),
    )


def _money(cents: int | None) -> Decimal:
    """Centavos para reais, sem passar por float. `None` é o filtro sem nenhuma linha."""
    return Decimal(int(cents or 0)).scaleb(-2)


@router.patch("/{transaction_id}/category", response_model=TransactionRead)
def update_category(
    transaction_id: uuid.UUID,
    data: TransactionCategoryUpdate,
    session: Session = Depends(get_session),
) -> Transaction:
    # Espera uma reaplicação de regras em andamento: sem isso ela gravaria por cima desta escolha.
    lock_transactions(session, [transaction_id])
    transaction = session.get(Transaction, transaction_id)
    if transaction is None:
        raise HTTPException(status_code=404, detail="Lançamento não encontrado.")
    category = None
    if data.category_id is not None:
        category = session.get(Category, data.category_id)
        if category is None:
            raise HTTPException(status_code=422, detail="Categoria inexistente.")
    transaction.category_id = data.category_id
    transaction.category_chosen_by_user = True
    transaction.exclude_from_reports = is_excluded_from_reports(
        category.kind if category else None,
        bill_payment=is_bill_payment(transaction.description, transaction.bank_type),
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
