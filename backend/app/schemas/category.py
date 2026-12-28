import uuid
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, model_validator

from app.services.text import normalize_text

MAX_NAME_LENGTH = 40
# Tokens do tema do front (`tag-1` a `tag-14`, em index.css) ou a etiqueta neutra.
Color = Literal["neutral", *(f"tag-{number}" for number in range(1, 15))]


def _clean_name(value: str) -> str:
    name = " ".join(value.split())
    if not normalize_text(name):
        raise ValueError("o nome não pode ficar vazio")
    if len(name) > MAX_NAME_LENGTH:
        raise ValueError(f"o nome pode ter no máximo {MAX_NAME_LENGTH} caracteres")
    if not name.isprintable():
        raise ValueError("o nome tem um caractere invisível")
    return name


Name = Annotated[str, AfterValidator(_clean_name)]


class CategoryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    color: str | None
    kind: str
    is_default: bool


class CategoryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    color: Color


class CategoryUpdate(BaseModel):
    """Só nome e cor: o tipo não muda, porque relatórios e metas dependem dele."""

    model_config = ConfigDict(extra="forbid")

    name: Name | None = None
    color: Color | None = None

    @model_validator(mode="after")
    def _something_to_change(self) -> "CategoryUpdate":
        sent = self.model_fields_set
        if not sent or any(getattr(self, field) is None for field in sent):
            raise ValueError("informe o nome ou a cor")
        return self
