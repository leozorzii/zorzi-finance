import uuid
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AccountCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    name: str = Field(min_length=1, max_length=100)
    type: Literal["checking", "credit_card"]
    institution: Literal["nubank", "inter", "other"]
    closing_day: int | None = Field(default=None, ge=1, le=31)
    due_day: int | None = Field(default=None, ge=1, le=31)

    @model_validator(mode="after")
    def card_needs_closing_and_due_day(self) -> Self:
        if self.type == "credit_card" and (self.closing_day is None or self.due_day is None):
            raise ValueError(
                "Cartão de crédito precisa do dia de fechamento e do dia de vencimento."
            )
        if self.type == "checking" and (self.closing_day is not None or self.due_day is not None):
            raise ValueError("Conta corrente não tem fechamento nem vencimento.")
        return self


class AccountRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    type: str
    institution: str
    closing_day: int | None
    due_day: int | None
