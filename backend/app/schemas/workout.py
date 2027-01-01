"""Entrada e saída da API de treinos. Faixas e regras de formato ficam aqui."""

import re
import uuid
from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    PlainSerializer,
    model_validator,
)

from app.schemas.common import UtcDateTime
from app.services.text import normalize_text

MAX_NAME_LENGTH = 60
MAX_SETS = 200  # por treino
MAX_TEMPLATE_EXERCISES = 50
MAX_TEMPLATE_SETS = 20
_WEIGHT = re.compile(r"\d{1,4}(\.\d{1,2})?")

WorkoutKind = Literal["strength", "activity"]


def _clean_name(value: str) -> str:
    name = " ".join(value.split())
    if not normalize_text(name):
        raise ValueError("o nome não pode ficar vazio")
    if len(name) > MAX_NAME_LENGTH:
        raise ValueError(f"o nome pode ter no máximo {MAX_NAME_LENGTH} caracteres")
    if not name.isprintable():
        raise ValueError("o nome tem um caractere invisível")
    return name


def _no_null_char(value: str) -> str:
    if "\x00" in value:  # o Postgres não grava, e o pedido viraria 500
        raise ValueError("a anotação tem um caractere inválido")
    return value


def _read_weight(value: object) -> Decimal | None:
    """Carga em quilos como texto ("42.50"). Vazio ou zero é o peso do corpo."""
    if value is None:
        return None
    if not isinstance(value, str) or not _WEIGHT.fullmatch(value):
        raise ValueError('a carga é um texto com até 2 casas, como "42.50"')
    weight = Decimal(value)
    if weight > 1000:
        raise ValueError("a carga vai até 1000 kg")
    return weight or None


Name = Annotated[str, AfterValidator(_clean_name)]
WeightIn = Annotated[Decimal | None, BeforeValidator(_read_weight)]
WeightOut = Annotated[
    Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str, when_used="json")
]
Reps = Annotated[int, Field(ge=1, le=999)]


class _Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _Read(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class SetWrite(_Body):
    id: uuid.UUID
    exercise_id: uuid.UUID
    exercise_position: Annotated[int, Field(ge=1, le=MAX_SETS)]
    set_number: Annotated[int, Field(ge=1, le=MAX_SETS)]
    reps: Reps
    weight_kg: WeightIn = None


class WorkoutWrite(_Body):
    """O treino inteiro, como o aparelho o tem agora."""

    device_id: uuid.UUID
    device_seq: Annotated[int, Field(ge=1, le=2**31 - 1)]
    base_version: Annotated[int, Field(ge=0)]
    template_id: uuid.UUID | None = None
    kind: WorkoutKind
    title: Name
    day: date
    started_at: AwareDatetime | None = None
    finished_at: AwareDatetime | None = None
    duration_minutes: Annotated[int, Field(ge=1, le=600)] | None = None
    effort: Annotated[int, Field(ge=1, le=10)] | None = None
    note: Annotated[str, Field(max_length=500), AfterValidator(_no_null_char)] | None = None
    sets: Annotated[list[SetWrite], Field(max_length=MAX_SETS)]

    @model_validator(mode="after")
    def _consistent(self) -> "WorkoutWrite":
        if self.kind == "activity":
            if self.sets:
                raise ValueError("atividade não tem séries")
            if self.duration_minutes is None:
                raise ValueError("informe a duração da atividade")
        elif not self.sets:
            raise ValueError("treino de musculação precisa de pelo menos uma série")
        if len({s.id for s in self.sets}) != len(self.sets):
            raise ValueError("há séries com o mesmo id")
        if len({(s.exercise_id, s.set_number) for s in self.sets}) != len(self.sets):
            raise ValueError("há duas séries com o mesmo número no mesmo exercício")
        return self


class SetRead(_Read):
    id: uuid.UUID
    exercise_id: uuid.UUID
    exercise_name: str
    exercise_position: int
    set_number: int
    reps: int
    weight_kg: WeightOut | None


class WorkoutRead(_Read):
    id: uuid.UUID
    template_id: uuid.UUID | None
    kind: WorkoutKind
    title: str
    day: date
    created_at: UtcDateTime
    started_at: UtcDateTime | None
    finished_at: UtcDateTime | None
    duration_minutes: int | None
    effort: int | None
    note: str | None
    version: int
    device_id: uuid.UUID
    sets: list[SetRead]


class WorkoutConflictRead(BaseModel):
    detail: str
    current: WorkoutRead


class WorkoutPage(BaseModel):
    workouts: list[WorkoutRead]
    next_before: str | None  # cursor da próxima página; None = acabou


class ExerciseDay(BaseModel):
    """As séries de um exercício num treino."""

    workout_id: uuid.UUID
    day: date
    sets: list[SetRead]


class ExerciseHistory(BaseModel):
    workouts: list[ExerciseDay]
    next_before: str | None


class ExerciseCreate(_Body):
    name: Name


class ExerciseUpdate(_Body):
    name: Name | None = None
    archived: bool | None = None

    @model_validator(mode="after")
    def _something_to_change(self) -> "ExerciseUpdate":
        sent = self.model_fields_set
        if not sent or any(getattr(self, field) is None for field in sent):
            raise ValueError("informe o nome ou se está arquivado")
        return self


class ExerciseRead(_Read):
    id: uuid.UUID
    name: str
    archived: bool


class ExerciseConflictRead(BaseModel):
    """Nome repetido. A tela usa `archived` para oferecer reativar."""

    detail: str
    exercise_id: uuid.UUID
    archived: bool


class TemplateExerciseWrite(_Body):
    exercise_id: uuid.UUID
    sets: Annotated[int, Field(ge=1, le=MAX_TEMPLATE_SETS)]
    target_reps: Reps | None = None


class TemplateWrite(_Body):
    name: Name
    kind: WorkoutKind
    exercises: Annotated[list[TemplateExerciseWrite], Field(max_length=MAX_TEMPLATE_EXERCISES)] = []

    @model_validator(mode="after")
    def _consistent(self) -> "TemplateWrite":
        if self.kind == "activity" and self.exercises:
            raise ValueError("atividade não tem exercícios")
        if len({e.exercise_id for e in self.exercises}) != len(self.exercises):
            raise ValueError("um exercício só entra uma vez na ficha")
        return self


class TemplateExerciseRead(_Read):
    exercise_id: uuid.UUID
    name: str
    archived: bool
    sets: int
    target_reps: int | None


class TemplateRead(_Read):
    id: uuid.UUID
    name: str
    kind: WorkoutKind
    exercises: list[TemplateExerciseRead]


class ScheduleDay(_Body):
    weekday: Annotated[int, Field(ge=0, le=6)]  # 0 = segunda
    template_id: uuid.UUID | None  # None = descanso


class ScheduleWrite(_Body):
    days: Annotated[list[ScheduleDay], Field(min_length=7, max_length=7)]

    @model_validator(mode="after")
    def _each_day_once(self) -> "ScheduleWrite":
        if len({d.weekday for d in self.days}) != 7:
            raise ValueError("envie cada dia da semana uma vez")
        return self


class RecentExercise(BaseModel):
    exercise_id: uuid.UUID
    workouts: list[ExerciseDay]  # os dois mais recentes, o último primeiro


class LastDuration(BaseModel):
    template_id: uuid.UUID | None
    title: str
    duration_minutes: int


class StartData(BaseModel):
    """Tudo o que o aparelho guarda para registrar sem o servidor."""

    templates: list[TemplateRead]
    exercises: list[ExerciseRead]  # só os ativos
    schedule: list[ScheduleDay]
    recent: list[RecentExercise]
    last_durations: list[LastDuration]
    week_start: date
    week: list[WorkoutRead]
