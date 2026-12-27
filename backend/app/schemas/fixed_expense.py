import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.schemas.common import Money

# previsto, vencido, pago
OccurrenceStatus = Literal["expected", "overdue", "paid"]

Amount = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class FixedExpenseInput(BaseModel):
    name: Name
    category_id: uuid.UUID
    amount: Amount
    due_day: int = Field(ge=1, le=31)
    # Qualquer dia do primeiro mês em que o valor vale. Sem ele, o mês atual.
    starts_on: date | None = None


class FixedExpenseSaved(BaseModel):
    id: uuid.UUID


class PaymentInput(BaseModel):
    """Marcar como pago sem lançamento. Sem data e valor, valem o vencimento e o previsto."""

    paid_on: date | None = None
    amount: Amount | None = None


class LinkInput(BaseModel):
    transaction_id: uuid.UUID


class FixedCategoryRead(BaseModel):
    id: uuid.UUID
    name: str
    color: str | None


class LinkedTransactionRead(BaseModel):
    id: uuid.UUID
    description: str
    bank_type: str | None
    date: date
    amount: Money  # positivo
    account_name: str


class PaymentRead(BaseModel):
    paid_on: date
    amount: Money
    transaction: LinkedTransactionRead | None


class OccurrenceRead(BaseModel):
    expense_id: uuid.UUID
    name: str
    category: FixedCategoryRead
    due_day: int
    due_date: date
    expected: Money
    status: OccurrenceStatus
    ended: bool  # o gasto foi encerrado (vale para este mês ou para os próximos)
    payment: PaymentRead | None
    suggestions: list[LinkedTransactionRead]


class FixedExpensesRead(BaseModel):
    month: str
    closed: bool  # mês anterior ao atual: a tela não oferece editar nem encerrar
    expected_total: Money
    paid_total: Money
    open_total: Money  # previsto das ocorrências ainda não pagas
    items: list[OccurrenceRead]
