"""Módulo de treinos (spec 0101). Não depende de nada das finanças."""

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship, validates

from app.core.database import Base
from app.services.text import normalize_text

_KINDS = "kind IN ('strength', 'activity')"


def _now() -> datetime:
    return datetime.now(UTC)


class Exercise(Base):
    """Um exercício de musculação. Nunca é apagado, só arquivado: o histórico aponta para ele."""

    __tablename__ = "exercises"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(60))
    # Nome sem acento e sem caixa, preenchido pelo modelo (como em `Category`).
    name_key: Mapped[str] = mapped_column(Text, unique=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    @property
    def archived(self) -> bool:
        return self.archived_at is not None

    @validates("name")
    def _fill_name_key(self, _key: str, name: str) -> str:
        self.name_key = normalize_text(name)
        return name


class WorkoutTemplate(Base):
    """Uma ficha (musculação) ou uma atividade (um esporte)."""

    __tablename__ = "workout_templates"
    __table_args__ = (CheckConstraint(_KINDS, name="ck_workout_templates_kind"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(60))
    name_key: Mapped[str] = mapped_column(Text, unique=True)
    kind: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)

    exercises: Mapped[list["WorkoutTemplateExercise"]] = relationship(
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="WorkoutTemplateExercise.position",
    )

    @validates("name")
    def _fill_name_key(self, _key: str, name: str) -> str:
        self.name_key = normalize_text(name)
        return name


class WorkoutTemplateExercise(Base):
    __tablename__ = "workout_template_exercises"
    __table_args__ = (
        UniqueConstraint("template_id", "position", name="uq_workout_template_exercises_position"),
        CheckConstraint("sets > 0", name="ck_workout_template_exercises_sets"),
        CheckConstraint("target_reps > 0", name="ck_workout_template_exercises_reps"),
    )

    template_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workout_templates.id", ondelete="CASCADE"), primary_key=True
    )
    exercise_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("exercises.id", ondelete="RESTRICT"), primary_key=True
    )
    position: Mapped[int] = mapped_column(Integer)
    sets: Mapped[int] = mapped_column(Integer)
    target_reps: Mapped[int | None] = mapped_column(Integer)

    exercise: Mapped[Exercise] = relationship()

    @property
    def name(self) -> str:
        return self.exercise.name

    @property
    def archived(self) -> bool:
        return self.exercise.archived


class WorkoutScheduleDay(Base):
    """O que está previsto para um dia da semana. Dia sem linha é descanso."""

    __tablename__ = "workout_schedule"
    __table_args__ = (
        CheckConstraint("weekday BETWEEN 0 AND 6", name="ck_workout_schedule_weekday"),
    )

    weekday: Mapped[int] = mapped_column(
        Integer, primary_key=True, autoincrement=False
    )  # 0=segunda
    template_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("workout_templates.id", ondelete="CASCADE")
    )


class Workout(Base):
    """Um treino feito. O id nasce no aparelho, para o reenvio não duplicar."""

    __tablename__ = "workouts"
    __table_args__ = (
        CheckConstraint(_KINDS, name="ck_workouts_kind"),
        CheckConstraint(
            "kind <> 'activity' OR duration_minutes IS NOT NULL", name="ck_workouts_activity"
        ),
        CheckConstraint("duration_minutes BETWEEN 1 AND 600", name="ck_workouts_duration"),
        CheckConstraint("effort BETWEEN 1 AND 10", name="ck_workouts_effort"),
        CheckConstraint("version >= 1", name="ck_workouts_version"),
        Index("ix_workouts_day", "day"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    template_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("workout_templates.id", ondelete="SET NULL")
    )
    kind: Mapped[str] = mapped_column(String(10))
    # Cópia do nome: mudar ou excluir a ficha não muda o que foi feito.
    title: Mapped[str] = mapped_column(String(60))
    day: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_minutes: Mapped[int | None] = mapped_column(Integer)
    effort: Mapped[int | None] = mapped_column(Integer)
    note: Mapped[str | None] = mapped_column(Text)
    # Controle de reenvio: ver `services/workouts.py`.
    version: Mapped[int] = mapped_column(Integer)
    device_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    device_seq: Mapped[int] = mapped_column(Integer)

    sets: Mapped[list["WorkoutSet"]] = relationship(
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="(WorkoutSet.exercise_position, WorkoutSet.exercise_id, WorkoutSet.set_number)",
    )


class WorkoutSet(Base):
    __tablename__ = "workout_sets"
    __table_args__ = (
        UniqueConstraint("workout_id", "exercise_id", "set_number", name="uq_workout_sets_number"),
        CheckConstraint("reps > 0", name="ck_workout_sets_reps"),
        CheckConstraint("weight_kg > 0", name="ck_workout_sets_weight"),
        Index("ix_workout_sets_exercise_id", "exercise_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    workout_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("workouts.id", ondelete="CASCADE"))
    exercise_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("exercises.id", ondelete="RESTRICT"))
    exercise_position: Mapped[int] = mapped_column(Integer)
    set_number: Mapped[int] = mapped_column(Integer)
    reps: Mapped[int] = mapped_column(Integer)
    # Vazio = peso do corpo.
    weight_kg: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))

    exercise: Mapped[Exercise] = relationship()

    @property
    def exercise_name(self) -> str:
        return self.exercise.name


class DeletedWorkout(Base):
    """Marca de treino excluído: um envio atrasado não o recria."""

    __tablename__ = "deleted_workouts"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
