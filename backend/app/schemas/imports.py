import uuid
from datetime import date

from pydantic import BaseModel, ConfigDict

from app.schemas.common import Money, UtcDateTime


class PreviewRowRead(BaseModel):
    index: int
    date: date
    effective_date: date
    description: str
    original_title: str
    bank_type: str | None  # tipo segundo o banco; a UI o mostra se a descrição vier vazia
    amount: Money
    type: str
    installment_number: int | None
    total_installments: int | None
    is_bill_payment: bool
    category_id: uuid.UUID | None
    status: str  # "new" | "duplicate"


class ImportPreviewRead(BaseModel):
    format: str
    account_id: uuid.UUID
    new_count: int
    duplicate_count: int
    rows: list[PreviewRowRead]
    warnings: list[str]  # regras ignoradas por estarem quebradas


class ImportConfirmRead(BaseModel):
    import_id: uuid.UUID | None
    imported: int
    skipped_duplicates: int
    warnings: list[str]


class ImportLogRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    account_id: uuid.UUID
    filename: str
    format: str
    transaction_count: int
    total_credit: Money
    total_debit: Money
    created_at: UtcDateTime
