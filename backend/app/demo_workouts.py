"""Treinos fictícios do modo demo: a divisão de exemplo da spec 0101 e quatro semanas feitas.

Determinístico: os ids saem do dia e do nome, então carregar de novo não duplica, e um treino
excluído na tela não volta (a marca de exclusão o recusa).
"""

import uuid
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import WorkoutScheduleDay, WorkoutTemplate
from app.schemas.workout import ScheduleDay, TemplateWrite, WorkoutWrite
from app.services import workout_plan, workouts

DEMO_DEVICE = uuid.UUID("de300000-0000-4000-8000-0000000000ff")
_NAMESPACE = uuid.UUID("5b0f3c1a-0d4e-4f55-9a57-1de3c0de0101")
WEEKS = 4

# ficha -> (dia da semana, [(exercício, séries, repetições, carga inicial ou None)])
_STRENGTH = {
    "Treino A (empurrar)": (
        0,
        [("Supino reto", 3, 10, "30"), ("Desenvolvimento", 3, 10, "14"), ("Flexão", 2, 12, None)],
    ),
    "Treino B (pernas)": (
        1,
        [("Agachamento", 3, 10, "40"), ("Leg press", 3, 12, "80"), ("Panturrilha", 3, 15, "30")],
    ),
    "Treino C (puxar)": (
        3,
        [
            ("Puxada na frente", 3, 10, "35"),
            ("Remada baixa", 3, 10, "35"),
            ("Barra fixa", 2, 6, None),
        ],
    ),
}
_SPORT, _SPORT_DAY = "Futevôlei", 5


def _create_plan(session: Session) -> None:
    """Só num banco sem nenhuma ficha: o que a pessoa montou na demo não é refeito."""
    if session.scalar(select(WorkoutTemplate.id).limit(1)):
        return
    known = {e.name: e for e in workout_plan.list_exercises(session)}
    days: dict[int, uuid.UUID] = {}
    for name, (weekday, rows) in _STRENGTH.items():
        exercises = []
        for exercise, sets, reps, _weight in rows:
            found = known.get(exercise) or workout_plan.create_exercise(session, exercise)
            exercises.append({"exercise_id": found.id, "sets": sets, "target_reps": reps})
        data = TemplateWrite(name=name, kind="strength", exercises=exercises)
        days[weekday] = workout_plan.save_template(session, data).id
    sport = TemplateWrite(name=_SPORT, kind="activity")
    days[_SPORT_DAY] = workout_plan.save_template(session, sport).id
    if not session.scalar(select(WorkoutScheduleDay.weekday).limit(1)):
        workout_plan.set_schedule(
            session, [ScheduleDay(weekday=d, template_id=days.get(d)) for d in range(7)]
        )


def _workout(template: WorkoutTemplate, day: date, week: int) -> dict:
    data = {
        "device_id": DEMO_DEVICE,
        "device_seq": 1,
        "base_version": 0,
        "template_id": template.id,
        "kind": template.kind,
        "title": template.name,
        "day": day,
        "effort": 6 + week % 3,
        "sets": [],
    }
    if template.kind == "activity":
        return data | {"duration_minutes": 60 + 15 * (week % 2)}
    _weekday, rows = _STRENGTH.get(template.name, (0, []))
    loads = {exercise: weight for exercise, _sets, _reps, weight in rows}
    for position, item in enumerate(template.exercises, start=1):
        start = loads.get(item.name)
        for number in range(1, item.sets + 1):
            data["sets"].append(
                {
                    "id": uuid.uuid5(_NAMESPACE, f"{day}/{template.name}/{item.name}/{number}"),
                    "exercise_id": item.exercise_id,
                    "exercise_position": position,
                    "set_number": number,
                    "reps": item.target_reps or 10,
                    # A carga sobe um pouco a cada semana, para o histórico ter o que mostrar.
                    "weight_kg": str(Decimal(start) + Decimal("2.5") * week) if start else None,
                }
            )
    return data


def load_workouts(session: Session, today: date) -> None:
    _create_plan(session)
    templates = {t.name: t for t in workout_plan.list_templates(session)}
    planned = {weekday: name for name, (weekday, _rows) in _STRENGTH.items()}
    planned[_SPORT_DAY] = _SPORT
    first = today - timedelta(days=today.weekday(), weeks=WEEKS - 1)
    for offset in range((today - first).days + 1):
        day = first + timedelta(days=offset)
        template = templates.get(planned.get(day.weekday(), ""))
        if template is None:
            continue
        # A carga depende só da data, e não de quando a demo foi carregada.
        week = day.toordinal() // 7 % WEEKS
        data = WorkoutWrite.model_validate(_workout(template, day, week))
        try:
            workouts.save(session, uuid.uuid5(_NAMESPACE, f"{day}"), data, today=today)
        except (workouts.WorkoutDeletedError, workouts.WorkoutConflictError):
            continue  # excluído ou editado na tela: fica como a pessoa deixou
