"""Contrato das parcelas futuras. O espelho no front é frontend/src/types/api.ts."""

import uuid
from datetime import date

from pydantic import BaseModel

from app.schemas.common import Money


class UpcomingInstallmentRead(BaseModel):
    account_id: uuid.UUID
    account_name: str
    description: str
    category_name: str | None
    category_color: str | None
    installment_number: int
    total_installments: int
    amount: Money
    due_date: date
    ambiguous: bool


class UpcomingMonthRead(BaseModel):
    month: str  # "AAAA-MM" do vencimento
    total: Money
    items: list[UpcomingInstallmentRead]


class InstallmentsRead(BaseModel):
    total: Money
    past_due_count: int
    months: list[UpcomingMonthRead]
