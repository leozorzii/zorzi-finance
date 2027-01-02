import uuid
from datetime import date

from pydantic import BaseModel

from app.schemas.common import Money


class PaymentSideRead(BaseModel):
    transaction_id: uuid.UUID
    account_name: str
    date: date
    amount: Money  # sempre positivo


class SuggestionRead(BaseModel):
    payment: PaymentSideRead
    receipt: PaymentSideRead
    ambiguous: bool
    bill_due_date: date
    bill_total: Money | None
    is_partial: bool


class LinkRead(BaseModel):
    pair_id: uuid.UUID
    payment: PaymentSideRead
    receipt: PaymentSideRead


class BillPaymentsRead(BaseModel):
    suggestions: list[SuggestionRead]
    links: list[LinkRead]
    unmatched: list[PaymentSideRead]


class LinkCreate(BaseModel):
    payment_id: uuid.UUID
    receipt_id: uuid.UUID
    # Ligação em lote: recusa o par se, agora, ele deixou de ser o único possível.
    require_unique: bool = False


class LinkCreated(BaseModel):
    pair_id: uuid.UUID
