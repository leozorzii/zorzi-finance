import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict

from app.schemas.common import Money


class TransactionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    account_id: uuid.UUID
    category_id: uuid.UUID | None
    description: str
    bank_type: str | None
    note: str | None
    amount: Money
    date: date
    effective_date: date
    type: str
    installment_number: int | None
    total_installments: int | None
    exclude_from_reports: bool
    import_id: uuid.UUID | None


class TransactionList(BaseModel):
    items: list[TransactionRead]
    total: int


class TransactionCategoryUpdate(BaseModel):
    category_id: uuid.UUID | None


class TransactionNoteUpdate(BaseModel):
    note: str | None
