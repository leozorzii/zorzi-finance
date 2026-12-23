import uuid
from datetime import date
from typing import Annotated, Any, Literal

from pydantic import BaseModel, StringConstraints

from app.schemas.common import Money

RuleName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class RuleCreate(BaseModel):
    """`conditions` é conferido por `rule_engine.validate_conditions`, com mensagens em pt-BR."""

    name: RuleName
    conditions: list[dict[str, Any]]
    category_id: uuid.UUID
    is_active: bool = True


class RuleUpdate(BaseModel):
    """Só os campos enviados mudam."""

    name: RuleName | None = None
    conditions: list[dict[str, Any]] | None = None
    category_id: uuid.UUID | None = None
    is_active: bool | None = None


class RuleRead(BaseModel):
    id: uuid.UUID
    name: str
    conditions: Any  # uma regra quebrada no banco pode ter qualquer formato
    category_id: str | None
    is_active: bool
    # default = veio com o app; edited = era do app e o usuário mudou; user = criada pelo usuário
    origin: Literal["default", "edited", "user"]
    problem: str | None  # por que a regra está sendo ignorada, se estiver quebrada


class RuleOrder(BaseModel):
    ids: list[uuid.UUID]


class RuleTest(BaseModel):
    conditions: list[dict[str, Any]]
    category_id: uuid.UUID | None = None


class RuleTestSample(BaseModel):
    id: uuid.UUID
    date: date
    description: str
    bank_type: str | None
    amount: Money
    category_id: uuid.UUID | None


class RuleTestRead(BaseModel):
    matched: int
    already_in_category: int | None  # None quando o teste não informou a categoria
    samples: list[RuleTestSample]
