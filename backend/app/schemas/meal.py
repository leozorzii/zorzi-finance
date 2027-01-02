"""Entrada e saída da API de nutrição. Faixas e regras de formato ficam aqui."""

import re
import unicodedata
import uuid
from datetime import date, time
from decimal import Decimal
from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    PlainSerializer,
)

from app.schemas.common import UtcDateTime
from app.services.text import normalize_text

MAX_TEXT_LENGTH = 500
_PROTEIN = re.compile(r"[0-9]{1,3}(\.[0-9])?")
_TIME = re.compile(r"([01][0-9]|2[0-3]):[0-5][0-9]")


def _clean_text(value: str) -> str:
    text = value.strip()
    if not normalize_text(text):
        raise ValueError("escreva o que comeu")
    if len(text) > MAX_TEXT_LENGTH:
        raise ValueError(f"o texto pode ter no máximo {MAX_TEXT_LENGTH} caracteres")
    # Cc = controle; Cs = meio caractere, que não dá para gravar. `isprintable()` recusaria emojis
    # compostos.
    if any(unicodedata.category(char) in ("Cc", "Cs") for char in text):
        raise ValueError("o texto tem um caractere inválido")
    return text


def _read_protein(value: object) -> Decimal | None:
    """Gramas como texto ("35" ou "12.5"). Diferente da carga dos treinos, zero é um valor."""
    if value is None:
        return None
    if not isinstance(value, str) or not _PROTEIN.fullmatch(value):
        raise ValueError('a proteína é um texto com até 1 casa, como "12.5"')
    protein = Decimal(value)
    if protein > 500:
        raise ValueError("a proteína vai até 500 g")
    return protein


def _read_time(value: object) -> time:
    if not isinstance(value, str) or not _TIME.fullmatch(value):
        raise ValueError('o horário é um texto como "12:40"')
    return time.fromisoformat(value)


Text = Annotated[str, AfterValidator(_clean_text)]
Kcal = Annotated[int, Field(strict=True, ge=0, le=10000)]
ProteinIn = Annotated[Decimal | None, BeforeValidator(_read_protein)]
ProteinOut = Annotated[
    Decimal, PlainSerializer(lambda v: f"{v:.1f}", return_type=str, when_used="json")
]
Version = Annotated[int, Field(strict=True, ge=0, le=2**31 - 1)]
TimeIn = Annotated[time, BeforeValidator(_read_time)]
TimeOut = Annotated[
    time, PlainSerializer(lambda v: f"{v:%H:%M}", return_type=str, when_used="json")
]


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _Read(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class MealWrite(_Body):
    """A refeição inteira, como o aparelho a tem agora."""

    day: date
    eaten_at: TimeIn
    text: Text
    kcal: Kcal | None = None
    protein_g: ProteinIn = None
    device_id: uuid.UUID
    device_seq: Annotated[int, Field(strict=True, ge=1, le=2**31 - 1)]
    base_version: Version


class MealRead(_Read):
    id: uuid.UUID
    day: date
    eaten_at: TimeOut
    text: str
    kcal: int | None
    protein_g: ProteinOut | None
    version: int
    created_at: UtcDateTime


class MealConflictRead(BaseModel):
    detail: str
    current: MealRead


class FavoriteWrite(_Body):
    text: Text
    kcal: Kcal | None = None
    protein_g: ProteinIn = None


class FavoriteUpdate(FavoriteWrite):
    base_version: Version  # a `version` que a tela tinha ao abrir o favorito


class FavoriteRead(_Read):
    id: uuid.UUID
    text: str
    kcal: int | None
    protein_g: ProteinOut | None
    last_used_at: UtcDateTime | None
    version: int


class RecentMeal(_Read):
    text: str
    kcal: int | None
    protein_g: ProteinOut | None


class FavoriteConflictRead(BaseModel):
    detail: str
    current: FavoriteRead


class StartData(BaseModel):
    """Tudo o que o aparelho guarda para registrar sem o servidor."""

    today: date  # o "hoje" do servidor, para a cópia local saber de que dia é
    favorites: list[FavoriteRead]
    recent: list[RecentMeal]
    today_meals: list[MealRead]
    yesterday_meals: list[MealRead]


class MealDay(BaseModel):
    day: date
    meals: list[MealRead]


class MealPage(BaseModel):
    days: list[MealDay]
    next_before: date | None  # dias antes deste; None = acabou
