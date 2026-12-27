import uuid
from datetime import datetime

from pydantic import BaseModel

from app.schemas.common import Money


class PlanLineRead(BaseModel):
    row: int  # número da linha na planilha; é a chave das escolhas
    name: str
    group: str
    total: Money


class PlanSplitRead(BaseModel):
    """Para onde vai o dinheiro. As quatro partes somam `total`."""

    limits: Money
    saving: Money
    skipped: Money
    pending: Money  # ainda sem destino
    total: Money


class PlanMonthRead(PlanSplitRead):
    month: str


class PlanPreviewRead(BaseModel):
    year: int
    lines: list[PlanLineRead]
    months: list[PlanMonthRead]
    year_total: PlanSplitRead
    # Já têm (ou já tiveram) meta mensal: o plano nunca altera uma meta existente.
    blocked_category_ids: list[uuid.UUID]
    saving_blocked: bool


class PlanImportRead(BaseModel):
    id: uuid.UUID
    filename: str
    year: int
    created_at: datetime
    goals: int


class PlanUndoRead(BaseModel):
    removed: int
    kept: int  # editadas depois da importação
