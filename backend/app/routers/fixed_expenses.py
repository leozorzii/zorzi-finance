import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import FixedExpense
from app.routers.dashboard import MonthParam, year_and_month
from app.schemas.fixed_expense import (
    FixedExpenseInput,
    FixedExpenseSaved,
    FixedExpensesRead,
    LinkInput,
    PaymentInput,
)
from app.services import fixed_expenses as service
from app.services.clock import get_today

router = APIRouter(prefix="/fixed-expenses", tags=["fixed-expenses"])

MonthPath = Annotated[str, Path(pattern=r"^(19|20)\d{2}-(0[1-9]|1[0-2])$")]


def _get(session: Session, expense_id: uuid.UUID) -> FixedExpense:
    expense = session.get(FixedExpense, expense_id)
    if expense is None:
        raise HTTPException(status_code=404, detail="Gasto fixo não encontrado.")
    return expense


def _first_day(month: str, today: date) -> date:
    year, month_number = year_and_month(month, today)
    return date(year, month_number, 1)


def _refused(error: service.FixedExpenseError) -> HTTPException:
    code = 409 if isinstance(error, service.LinkConflictError) else 422
    return HTTPException(status_code=code, detail=str(error))


@router.get("", response_model=FixedExpensesRead)
def list_fixed_expenses(
    month: MonthParam = None,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> FixedExpensesRead:
    """Ocorrências do mês (`YYYY-MM`; sem ele, o atual), com as sugestões de lançamento."""
    year, month_number = year_and_month(month, today)
    return service.list_month(session, month=date(year, month_number, 1), today=today)


@router.post("", response_model=FixedExpenseSaved, status_code=status.HTTP_201_CREATED)
def create_fixed_expense(
    data: FixedExpenseInput,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> FixedExpenseSaved:
    try:
        expense = service.create(
            session,
            name=data.name,
            category_id=data.category_id,
            amount=data.amount,
            due_day=data.due_day,
            starts_on=data.starts_on or today,
        )
    except service.FixedExpenseError as error:
        raise _refused(error) from None
    return FixedExpenseSaved(id=expense.id)


@router.put("/{expense_id}", response_model=FixedExpenseSaved)
def update_fixed_expense(
    expense_id: uuid.UUID,
    data: FixedExpenseInput,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> FixedExpenseSaved:
    expense = _get(session, expense_id)
    try:
        service.update(
            session,
            expense,
            name=data.name,
            category_id=data.category_id,
            amount=data.amount,
            due_day=data.due_day,
            starts_on=data.starts_on,
            today=today,
        )
    except service.FixedExpenseError as error:
        raise _refused(error) from None
    return FixedExpenseSaved(id=expense.id)


@router.delete("/{expense_id}", status_code=status.HTTP_204_NO_CONTENT)
def end_fixed_expense(
    expense_id: uuid.UUID,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> None:
    service.end(session, _get(session, expense_id), today)


@router.put("/{expense_id}/months/{month}/payment", status_code=status.HTTP_204_NO_CONTENT)
def mark_paid(
    expense_id: uuid.UUID,
    month: MonthPath,
    data: PaymentInput,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> None:
    """Marca como pago sem lançamento vinculado. Não cria nenhuma transação."""
    try:
        service.mark_paid(
            session,
            _get(session, expense_id),
            _first_day(month, today),
            paid_on=data.paid_on,
            amount=data.amount,
            today=today,
        )
    except service.FixedExpenseError as error:
        raise _refused(error) from None


@router.put("/{expense_id}/months/{month}/link", status_code=status.HTTP_204_NO_CONTENT)
def link_transaction(
    expense_id: uuid.UUID,
    month: MonthPath,
    data: LinkInput,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> None:
    try:
        service.link(
            session,
            _get(session, expense_id),
            _first_day(month, today),
            data.transaction_id,
            today=today,
        )
    except service.FixedExpenseError as error:
        raise _refused(error) from None


@router.delete("/{expense_id}/months/{month}/payment", status_code=status.HTTP_204_NO_CONTENT)
def unmark_paid(
    expense_id: uuid.UUID,
    month: MonthPath,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> None:
    try:
        service.unmark_paid(session, _get(session, expense_id), _first_day(month, today))
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None
