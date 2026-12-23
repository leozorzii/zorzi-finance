import uuid

from pydantic import BaseModel, ConfigDict, Field


class RuleAction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    set_category: uuid.UUID


class RuleWrite(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    name: str = Field(min_length=1, max_length=100)
    priority: int = Field(default=100, ge=0, le=2_147_483_647)
    conditions: list[dict[str, str | int]]
    actions: RuleAction
    is_active: bool = True


class RuleRead(RuleWrite):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
