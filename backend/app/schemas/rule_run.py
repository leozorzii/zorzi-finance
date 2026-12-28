import uuid
from datetime import date

from pydantic import BaseModel, Field

from app.schemas.common import Money, UtcDateTime


class RuleChangeChoice(BaseModel):
    """Uma mudança aceita na prévia. O "de/para" serve para notar se a prévia ficou velha."""

    transaction_id: uuid.UUID
    from_category_id: uuid.UUID | None
    to_category_id: uuid.UUID


class RuleRunCreate(BaseModel):
    changes: list[RuleChangeChoice] = Field(min_length=1)


class ProposedChangeRead(RuleChangeChoice):
    date: date
    description: str
    bank_type: str | None
    amount: Money
    rule_name: str | None  # None = nenhuma regra casou; vale a categoria de reserva
    # False = lançamento antigo: não se sabe se a categoria atual veio de regra ou do usuário
    origin_known: bool


class RuleRunPreviewRead(BaseModel):
    changes: list[ProposedChangeRead]
    protected: int  # ficariam diferentes, mas a categoria foi escolhida pelo usuário
    warnings: list[str]


class RuleRunRead(BaseModel):
    id: uuid.UUID
    created_at: UtcDateTime
    changed: int


class RuleRunUndoRead(BaseModel):
    restored: int
    skipped: int  # editados depois: a edição mais nova foi mantida
