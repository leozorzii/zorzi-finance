"""Treinos feitos: gravação que aceita reenvio, exclusão, histórico e o pacote para registrar.

**Reenviar sem duplicar** (spec 0101). O aparelho manda o treino inteiro, com o id que ele criou,
e três números: `device_id`, `device_seq` (contador do aparelho) e `base_version` (a versão que
ele conhecia). Do mesmo aparelho vale o maior `device_seq`; de outro, só quem parte da versão
atual. Assim uma resposta perdida, um envio atrasado e dois aparelhos não se atropelam.
"""

import threading
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import (
    DeletedWorkout,
    Exercise,
    Workout,
    WorkoutSet,
    WorkoutTemplate,
)
from app.schemas.workout import (
    ExerciseDay,
    LastDuration,
    RecentExercise,
    SetRead,
    WorkoutWrite,
)
from app.services.clock import as_utc

# Gravar e excluir leem antes de escrever. O app roda com um worker só, então um lock do processo
# basta (como nas tentativas de login).
write_lock = threading.Lock()

FIRST_DAY = date(2000, 1, 1)
RECENT_PER_EXERCISE = 2

# "Mais recente": por dia, depois pelo início (ou, sem ele, pela chegada ao servidor).
_MOMENT = func.coalesce(Workout.started_at, Workout.created_at)
_NEWEST_FIRST = (Workout.day.desc(), _MOMENT.desc(), Workout.id.desc())
_WITH_SETS = selectinload(Workout.sets).selectinload(WorkoutSet.exercise)


class WorkoutError(Exception):
    """Dado recusado. A mensagem é para a tela."""


class WorkoutDeletedError(Exception):
    pass


class WorkoutConflictError(Exception):
    def __init__(self, current: Workout) -> None:
        super().__init__("Este treino mudou em outro aparelho.")
        self.current = current


@dataclass
class Saved:
    workout: Workout
    created: bool


def find(session: Session, workout_id: uuid.UUID) -> Workout | None:
    query = select(Workout).options(_WITH_SETS).where(Workout.id == workout_id)
    return session.scalar(query.execution_options(populate_existing=True))


def save(session: Session, workout_id: uuid.UUID, data: WorkoutWrite, *, today: date) -> Saved:
    """Cria ou substitui o treino inteiro, com as séries."""
    if not FIRST_DAY <= data.day <= today:
        raise WorkoutError("A data do treino não pode ser futura nem anterior a 2000.")
    with write_lock:
        try:
            return _save(session, workout_id, data)
        except IntegrityError:
            session.rollback()
            raise WorkoutError(
                "Não deu para gravar: um id de série já pertence a outro treino."
            ) from None


def _save(session: Session, workout_id: uuid.UUID, data: WorkoutWrite) -> Saved:
    if session.get(DeletedWorkout, workout_id) is not None:
        raise WorkoutDeletedError
    workout = find(session, workout_id)
    created = workout is None
    if workout is not None:
        if workout.device_id == data.device_id:
            if data.device_seq <= workout.device_seq:  # repetição ou envio atrasado
                session.commit()
                return Saved(workout, created=False)
        elif data.base_version != workout.version:
            session.commit()
            raise WorkoutConflictError(workout)

    wanted = {s.exercise_id for s in data.sets}
    found = session.scalars(select(Exercise.id).where(Exercise.id.in_(wanted))).all()
    if len(found) != len(wanted):
        raise WorkoutError("Um dos exercícios deste treino não existe.")

    # Antes de mexer na sessão: a consulta gravaria o treino pela metade.
    # A ficha pode ter sido excluída enquanto o aparelho estava sem servidor.
    template = data.template_id and session.get(WorkoutTemplate, data.template_id)
    if workout is None:
        workout = Workout(id=workout_id, version=0)
        session.add(workout)
    else:
        # As séries antigas saem antes: as novas reusam ids e números.
        workout.sets.clear()
        session.flush()

    workout.template_id = template.id if template else None
    for field in ("kind", "title", "day", "duration_minutes", "effort", "note"):
        setattr(workout, field, getattr(data, field))
    # Em UTC antes de gravar: o SQLite guarda só o relógio, sem o fuso.
    workout.started_at = data.started_at and data.started_at.astimezone(UTC)
    workout.finished_at = data.finished_at and data.finished_at.astimezone(UTC)
    workout.device_id, workout.device_seq = data.device_id, data.device_seq
    workout.version += 1
    workout.sets.extend(WorkoutSet(**s.model_dump()) for s in data.sets)
    session.commit()
    return Saved(find(session, workout_id), created=created)


def delete(session: Session, workout_id: uuid.UUID) -> None:
    """Exclui e deixa a marca, mesmo para um id nunca visto (um envio pode estar a caminho)."""
    with write_lock:
        workout = session.get(Workout, workout_id)
        if workout is not None:
            session.delete(workout)
        if session.get(DeletedWorkout, workout_id) is None:
            session.add(DeletedWorkout(id=workout_id))
        session.commit()


# --- histórico -----------------------------------------------------------------------------------


def _cursor(workout: Workout) -> str:
    moment = as_utc(workout.started_at or workout.created_at)
    return f"{workout.day.isoformat()}~{moment.isoformat()}~{workout.id.hex}"


def _older_than(cursor: str):
    try:
        day_text, moment_text, id_text = cursor.split("~")
        day = date.fromisoformat(day_text)
        moment = as_utc(datetime.fromisoformat(moment_text))
        workout_id = uuid.UUID(id_text)
    except ValueError:
        raise WorkoutError("Cursor de página inválido.") from None
    return or_(
        Workout.day < day,
        and_(Workout.day == day, _MOMENT < moment),
        and_(Workout.day == day, _MOMENT == moment, Workout.id < workout_id),
    )


def history(
    session: Session,
    *,
    before: str | None,
    limit: int,
    exercise_id: uuid.UUID | None = None,
    day: date | None = None,
) -> tuple[list[Workout], str | None]:
    """Uma página, do mais novo para o mais antigo, e o cursor da próxima."""
    query = select(Workout).options(_WITH_SETS).order_by(*_NEWEST_FIRST).limit(limit + 1)
    if before is not None:
        query = query.where(_older_than(before))
    if day is not None:
        query = query.where(Workout.day == day)
    if exercise_id is not None:
        query = query.where(Workout.sets.any(WorkoutSet.exercise_id == exercise_id))
    found = list(session.scalars(query))
    page = found[:limit]
    return page, _cursor(page[-1]) if len(found) > limit else None


def exercise_day(workout: Workout, exercise_id: uuid.UUID) -> ExerciseDay:
    sets = [SetRead.model_validate(s) for s in workout.sets if s.exercise_id == exercise_id]
    return ExerciseDay(workout_id=workout.id, day=workout.day, sets=sets)


# --- pacote para registrar -----------------------------------------------------------------------


def recent_by_exercise(session: Session) -> list[RecentExercise]:
    """Os dois treinos mais recentes de cada exercício.

    Dois, e não um: se o aparelho excluir o treino em andamento, ainda sobra a referência.
    """
    pairs = (
        select(WorkoutSet.exercise_id, WorkoutSet.workout_id)
        .group_by(WorkoutSet.exercise_id, WorkoutSet.workout_id)
        .subquery()
    )
    position = func.row_number().over(partition_by=pairs.c.exercise_id, order_by=_NEWEST_FIRST)
    ranked = (
        select(pairs.c.exercise_id, pairs.c.workout_id, position.label("position"))
        .join(Workout, Workout.id == pairs.c.workout_id)
        .subquery()
    )
    rows = session.execute(
        select(ranked.c.exercise_id, ranked.c.workout_id)
        .where(ranked.c.position <= RECENT_PER_EXERCISE)
        .order_by(ranked.c.exercise_id, ranked.c.position)
    ).all()
    query = select(Workout).options(_WITH_SETS).where(Workout.id.in_({r.workout_id for r in rows}))
    workouts = {w.id: w for w in session.scalars(query)}

    recent: dict[uuid.UUID, list[ExerciseDay]] = {}
    for exercise_id, workout_id in rows:
        recent.setdefault(exercise_id, []).append(exercise_day(workouts[workout_id], exercise_id))
    return [RecentExercise(exercise_id=key, workouts=value) for key, value in recent.items()]


def last_durations(session: Session) -> list[LastDuration]:
    """A duração da última vez de cada atividade (pela ficha; na avulsa, pelo nome)."""
    query = (
        select(Workout.template_id, Workout.title, Workout.duration_minutes)
        .where(Workout.kind == "activity")
        .order_by(*_NEWEST_FIRST)
    )
    latest: dict[object, LastDuration] = {}
    for row in session.execute(query):
        key = row.template_id or row.title.casefold()
        latest.setdefault(key, LastDuration.model_validate(row._asdict()))
    return list(latest.values())


def week_of(session: Session, today: date) -> tuple[date, list[Workout]]:
    """Os treinos da semana (segunda a domingo) em que `today` cai."""
    monday = today - timedelta(days=today.weekday())
    query = (
        select(Workout)
        .options(_WITH_SETS)
        .where(Workout.day >= monday, Workout.day <= monday + timedelta(days=6))
        .order_by(*_NEWEST_FIRST)
    )
    return monday, list(session.scalars(query))
