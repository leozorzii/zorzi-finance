import uuid
from datetime import date as Date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.schemas.common import Money

MovementKind = Literal["contribution", "redemption"]

Amount = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
Percent = Annotated[Decimal, Field(gt=0, le=300, max_digits=6, decimal_places=2)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class InvestmentInput(BaseModel):
    name: Name
    cdi_percent: Percent


class InvestmentSaved(BaseModel):
    id: uuid.UUID


class MovementInput(BaseModel):
    """Com `transaction_id`, data e valor vêm do lançamento; sem ele, são obrigatórios."""

    kind: MovementKind
    transaction_id: uuid.UUID | None = None
    date: Date | None = None
    amount: Amount | None = None
    closes_all: bool = False  # só no resgate: a caixinha foi zerada


class Totals(BaseModel):
    """Estimativa. `net` é o que cairia na conta num resgate hoje."""

    principal: Money
    gross: Money
    earnings: Money
    iof: Money
    income_tax: Money
    net: Money


class LotRead(BaseModel):
    date: Date
    days: int
    principal: Money
    gross: Money
    iof: Money
    income_tax: Money
    income_tax_percent: str
    net: Money


class MovementRead(BaseModel):
    id: uuid.UUID
    kind: MovementKind
    date: Date
    amount: Money
    closes_all: bool
    linked: bool  # veio de um lançamento importado
    shortfall: Money | None  # quanto o resgate passou do saldo estimado


class InvestmentRead(Totals):
    id: uuid.UUID
    name: str
    cdi_percent: Money
    missing_rates: bool  # falta taxa em parte do período: o rendimento está incompleto
    lots: list[LotRead]
    movements: list[MovementRead]


class PendingRead(BaseModel):
    """Lançamento de RDB importado que ainda não foi ligado a uma caixinha."""

    transaction_id: uuid.UUID
    kind: MovementKind
    date: Date
    amount: Money  # positivo
    bank_type: str
    account_name: str


class RatesRead(BaseModel):
    last_date: Date | None  # o rendimento está calculado até aqui
    annual_rate: str | None
    annual_rate_date: Date | None


class InvestmentsRead(BaseModel):
    totals: Totals
    items: list[InvestmentRead]
    pending: list[PendingRead]
    rates: RatesRead


class RefreshRead(BaseModel):
    status: Literal["updated", "unavailable", "disabled"]
    message: str | None
    last_date: Date | None
