import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from app.schemas.common import Money

GoalKind = Literal["category", "total", "saving"]
GoalPeriod = Literal["week", "month"]
# Limites: ok, warning, over. Aporte: pending, reached.
GoalStatus = Literal["ok", "warning", "over", "pending", "reached"]

Amount = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]


class GoalCreate(BaseModel):
    kind: GoalKind
    period: GoalPeriod = "month"
    category_id: uuid.UUID | None = None
    amount: Amount
    # Qualquer dia do primeiro período em que o valor vale. Sem ele, o período atual.
    starts_on: date | None = None


class GoalUpdate(BaseModel):
    amount: Amount
    starts_on: date | None = None


class GoalSaved(BaseModel):
    id: uuid.UUID


class GoalCategoryRead(BaseModel):
    id: uuid.UUID
    name: str
    color: str | None


class GoalProgressRead(BaseModel):
    start: date
    end: date
    target: Money
    actual: Money
    remaining: Money  # target - actual; negativo quando passou
    percent: str  # uma casa, sempre arredondado para baixo
    status: GoalStatus
    closed: bool  # o período já terminou


class GoalVersionRead(BaseModel):
    starts_on: date
    amount: Money | None  # None: a meta para de valer


class GoalRead(BaseModel):
    id: uuid.UUID
    kind: GoalKind
    period: GoalPeriod
    category: GoalCategoryRead | None
    ended: bool
    current: GoalProgressRead | None  # None: a meta não vale no período escolhido
    history: list[GoalProgressRead]  # períodos anteriores, do mais recente ao mais antigo
    # Editar ou encerrar apaga as versões depois do período escolhido (sem escolha, o de hoje): com
    # estes dois campos a tela avisa antes.
    this_period: date
    versions: list[GoalVersionRead]


class GoalsRead(BaseModel):
    month: str
    goals: list[GoalRead]
