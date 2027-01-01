"""Exercícios, fichas e a divisão semanal (o que se planeja, não o que se fez)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import Exercise, WorkoutScheduleDay, WorkoutTemplate, WorkoutTemplateExercise
from app.schemas.workout import ScheduleDay, TemplateWrite
from app.services.text import normalize_text
from app.services.workouts import write_lock


class ExerciseTakenError(Exception):
    def __init__(self, existing: Exercise) -> None:
        archived = " arquivado. Reative-o" if existing.archived else ""
        super().__init__(f'Já existe um exercício chamado "{existing.name}"{archived}.')
        self.existing = existing


class TemplateTakenError(Exception):
    """Nome de ficha repetido."""


class PlanError(Exception):
    """Pedido que aponta para algo que não existe."""


def list_exercises(session: Session, *, only_active: bool = False) -> list[Exercise]:
    query = select(Exercise).order_by(Exercise.name_key)
    if only_active:
        query = query.where(Exercise.archived_at.is_(None))
    return list(session.scalars(query))


def _check_exercise_name(session: Session, name: str, own_id: uuid.UUID | None = None) -> None:
    query = select(Exercise).where(Exercise.name_key == normalize_text(name))
    existing = session.scalar(query)
    if existing is not None and existing.id != own_id:
        raise ExerciseTakenError(existing)


def create_exercise(session: Session, name: str) -> Exercise:
    _check_exercise_name(session, name)
    exercise = Exercise(name=name)
    session.add(exercise)
    _commit_exercise(session, name)
    return exercise


def update_exercise(
    session: Session, exercise: Exercise, name: str | None, archived: bool | None
) -> Exercise:
    if name is not None:
        _check_exercise_name(session, name, exercise.id)
        exercise.name = name
    if archived is not None and archived != exercise.archived:
        exercise.archived_at = datetime.now(UTC) if archived else None
    _commit_exercise(session, name or exercise.name)
    return exercise


def _commit_exercise(session: Session, name: str) -> None:
    """O banco tem a última palavra quando dois pedidos chegam juntos."""
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        _check_exercise_name(session, name)
        raise


def list_templates(session: Session) -> list[WorkoutTemplate]:
    exercises = selectinload(WorkoutTemplate.exercises)
    query = select(WorkoutTemplate).options(
        exercises.selectinload(WorkoutTemplateExercise.exercise)
    )
    return list(session.scalars(query.order_by(WorkoutTemplate.name_key)))


def save_template(
    session: Session, data: TemplateWrite, template: WorkoutTemplate | None = None
) -> WorkoutTemplate:
    """Cria a ficha ou substitui a que veio, exercícios inclusive."""
    query = select(WorkoutTemplate.id).where(WorkoutTemplate.name_key == normalize_text(data.name))
    taken = f'Já existe uma ficha chamada "{data.name}" (acentos e maiúsculas não contam).'
    if session.scalar(query) not in (None, template.id if template else None):
        raise TemplateTakenError(taken)
    wanted = [e.exercise_id for e in data.exercises]
    found = session.scalars(select(Exercise.id).where(Exercise.id.in_(wanted))).all()
    if len(found) != len(wanted):
        raise PlanError("Um dos exercícios não existe.")

    if template is None:
        template = WorkoutTemplate()
        session.add(template)
    try:
        template.name, template.kind = data.name, data.kind
        # As linhas antigas saem antes das novas entrarem, para não repetir a posição. O `flush`
        # já grava o nome, então também pode bater na chave única.
        template.exercises.clear()
        session.flush()
        template.exercises.extend(
            WorkoutTemplateExercise(position=position, **exercise.model_dump())
            for position, exercise in enumerate(data.exercises, start=1)
        )
        session.commit()
    except IntegrityError:
        session.rollback()
        raise TemplateTakenError(taken) from None
    session.expire(template)
    return template


def delete_template(session: Session, template_id: uuid.UUID) -> bool:
    """Treinos passados ficam (sem o vínculo) e o dia da semana vira descanso."""
    with write_lock:  # não cruza com um treino sendo gravado com esta ficha
        result = session.execute(delete(WorkoutTemplate).where(WorkoutTemplate.id == template_id))
        session.commit()
    return result.rowcount == 1


def schedule(session: Session) -> list[ScheduleDay]:
    """Sempre os sete dias; sem linha no banco é descanso."""
    planned = {d.weekday: d.template_id for d in session.scalars(select(WorkoutScheduleDay))}
    return [ScheduleDay(weekday=day, template_id=planned.get(day)) for day in range(7)]


def set_schedule(session: Session, days: list[ScheduleDay]) -> list[ScheduleDay]:
    wanted = {d.template_id for d in days if d.template_id}
    found = session.scalars(select(WorkoutTemplate.id).where(WorkoutTemplate.id.in_(wanted))).all()
    if len(found) != len(wanted):
        raise PlanError("Uma das fichas não existe mais. Recarregue a página.")
    session.execute(delete(WorkoutScheduleDay))
    session.add_all(
        WorkoutScheduleDay(weekday=d.weekday, template_id=d.template_id)
        for d in days
        if d.template_id
    )
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise PlanError("A semana mudou em outro lugar. Recarregue a página.") from None
    return schedule(session)
