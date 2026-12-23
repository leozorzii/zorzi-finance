import uuid
from typing import Annotated, Literal, Self

from pydantic import BaseModel, Field, StringConstraints, model_validator

AccountName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
AccountType = Literal["checking", "credit_card"]
Institution = Literal["nubank", "inter", "other"]
DayOfMonth = Annotated[int, Field(ge=1, le=31)]


class AccountCreate(BaseModel):
    name: AccountName
    type: AccountType
    institution: Institution
    closing_day: DayOfMonth | None = None
    due_day: DayOfMonth | None = None

    @model_validator(mode="after")
    def billing_days_match_the_type(self) -> Self:
        if self.type == "checking":
            self.closing_day = self.due_day = None  # conta corrente não tem fatura
        elif self.closing_day is None or self.due_day is None:
            raise ValueError(
                "Cartão de crédito precisa do dia de fechamento e do dia de vencimento."
            )
        return self


class AccountUpdate(BaseModel):
    """Só os campos enviados mudam. O resultado final é validado como um `AccountCreate`."""

    name: AccountName | None = None
    type: AccountType | None = None
    institution: Institution | None = None
    closing_day: DayOfMonth | None = None
    due_day: DayOfMonth | None = None
    # Ao mudar o fechamento ou o vencimento: refazer a data de caixa do que já foi importado
    # (corrigir um cadastro errado) ou manter (o banco mudou a data daqui para a frente)?
    recalculate_effective_dates: bool = True


class AccountRead(BaseModel):
    id: uuid.UUID
    name: str
    type: str
    institution: str
    closing_day: int | None
    due_day: int | None
    transaction_count: int


class AccountUpdateRead(AccountRead):
    recalculated: int  # lançamentos que mudaram de data de caixa
