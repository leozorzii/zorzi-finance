"""Rotas de treinos. As de caminho fixo vêm antes de `/{workout_id}`.

São funções `def` (rodam em threads), porque gravar e excluir esperam um lock.
"""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from sqlalchemy.orm import Session

from app.core.body_limit import limited_body_route
from app.core.database import get_session
from app.models import Exercise, Workout, WorkoutTemplate
from app.schemas.workout import (
    ExerciseConflictRead,
    ExerciseCreate,
    ExerciseHistory,
    ExerciseRead,
    ExerciseUpdate,
    ScheduleDay,
    ScheduleWrite,
    StartData,
    TemplateRead,
    TemplateWrite,
    WorkoutConflictRead,
    WorkoutPage,
    WorkoutRead,
    WorkoutWrite,
)
from app.services import workout_plan as plan
from app.services import workouts as service
from app.services.clock import get_today

MAX_BODY_BYTES = 64 * 1024

router = APIRouter(
    prefix="/workouts",
    tags=["workouts"],
    route_class=limited_body_route(APIRoute, MAX_BODY_BYTES, "Pedido grande demais."),
)

Limit = Annotated[int, Query(ge=1, le=50)]
Cursor = Annotated[str | None, Query(max_length=100)]


def _error(code: int, error: object) -> HTTPException:
    return HTTPException(status_code=code, detail=str(error))


def _get_exercise(session: Session, exercise_id: uuid.UUID) -> Exercise:
    exercise = session.get(Exercise, exercise_id)
    if exercise is None:
        raise _error(404, "Exercício não encontrado.")
    return exercise


def _taken(error: plan.ExerciseTakenError) -> JSONResponse:
    body = ExerciseConflictRead(
        detail=str(error), exercise_id=error.existing.id, archived=error.existing.archived
    )
    return JSONResponse(body.model_dump(mode="json"), status_code=409)


@router.get("/start-data", response_model=StartData)
def start_data(today: date = Depends(get_today), session: Session = Depends(get_session)):
    monday, week = service.week_of(session, today)
    return {
        "templates": plan.list_templates(session),
        "exercises": plan.list_exercises(session, only_active=True),
        "schedule": plan.schedule(session),
        "recent": service.recent_by_exercise(session),
        "last_durations": service.last_durations(session),
        "week_start": monday,
        "week": week,
    }


@router.get("/exercises", response_model=list[ExerciseRead])
def list_exercises(session: Session = Depends(get_session)):
    return plan.list_exercises(session)


@router.post(
    "/exercises",
    response_model=ExerciseRead,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"model": ExerciseConflictRead}},
)
def create_exercise(data: ExerciseCreate, session: Session = Depends(get_session)):
    try:
        return plan.create_exercise(session, data.name)
    except plan.ExerciseTakenError as error:
        return _taken(error)


@router.patch(
    "/exercises/{exercise_id}",
    response_model=ExerciseRead,
    responses={409: {"model": ExerciseConflictRead}},
)
def update_exercise(
    exercise_id: uuid.UUID, data: ExerciseUpdate, session: Session = Depends(get_session)
):
    exercise = _get_exercise(session, exercise_id)
    try:
        return plan.update_exercise(session, exercise, data.name, data.archived)
    except plan.ExerciseTakenError as error:
        return _taken(error)


@router.get("/exercises/{exercise_id}/history", response_model=ExerciseHistory)
def exercise_history(
    exercise_id: uuid.UUID,
    before: Cursor = None,
    limit: Limit = 20,
    session: Session = Depends(get_session),
):
    _get_exercise(session, exercise_id)
    try:
        page, next_before = service.history(
            session, before=before, limit=limit, exercise_id=exercise_id
        )
    except service.WorkoutError as error:
        raise _error(422, error) from None
    return {
        "workouts": [service.exercise_day(w, exercise_id) for w in page],
        "next_before": next_before,
    }


@router.get("/templates", response_model=list[TemplateRead])
def list_templates(session: Session = Depends(get_session)):
    return plan.list_templates(session)


def _save_template(
    session: Session, data: TemplateWrite, template: WorkoutTemplate | None = None
) -> WorkoutTemplate:
    try:
        return plan.save_template(session, data, template)
    except plan.TemplateTakenError as error:
        raise _error(409, error) from None
    except plan.PlanError as error:
        raise _error(422, error) from None


@router.post("/templates", response_model=TemplateRead, status_code=status.HTTP_201_CREATED)
def create_template(data: TemplateWrite, session: Session = Depends(get_session)):
    return _save_template(session, data)


@router.put("/templates/{template_id}", response_model=TemplateRead)
def update_template(
    template_id: uuid.UUID, data: TemplateWrite, session: Session = Depends(get_session)
):
    template = session.get(WorkoutTemplate, template_id)
    if template is None:
        raise _error(404, "Ficha não encontrada.")
    return _save_template(session, data, template)


@router.delete("/templates/{template_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_template(template_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    if not plan.delete_template(session, template_id):
        raise _error(404, "Ficha não encontrada.")


@router.get("/schedule", response_model=list[ScheduleDay])
def read_schedule(session: Session = Depends(get_session)):
    return plan.schedule(session)


@router.put("/schedule", response_model=list[ScheduleDay])
def write_schedule(data: ScheduleWrite, session: Session = Depends(get_session)):
    try:
        return plan.set_schedule(session, data.days)
    except plan.PlanError as error:
        raise _error(422, error) from None


@router.get("", response_model=WorkoutPage)
def list_workouts(
    before: Cursor = None,
    limit: Limit = 20,
    day: date | None = None,
    session: Session = Depends(get_session),
):
    try:
        page, next_before = service.history(session, before=before, limit=limit, day=day)
    except service.WorkoutError as error:
        raise _error(422, error) from None
    return {"workouts": page, "next_before": next_before}


@router.get("/{workout_id}", response_model=WorkoutRead)
def read_workout(workout_id: uuid.UUID, session: Session = Depends(get_session)) -> Workout:
    workout = service.find(session, workout_id)
    if workout is None:
        raise _error(404, "Treino não encontrado.")
    return workout


@router.put(
    "/{workout_id}",
    response_model=WorkoutRead,
    responses={
        201: {"model": WorkoutRead},
        409: {"model": WorkoutConflictRead},
        410: {"description": "O treino foi excluído"},
    },
)
def save_workout(
    workout_id: uuid.UUID,
    data: WorkoutWrite,
    response: Response,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
):
    try:
        saved = service.save(session, workout_id, data, today=today)
    except service.WorkoutDeletedError:
        raise _error(410, "Este treino foi excluído.") from None
    except service.WorkoutConflictError as error:
        current = WorkoutRead.model_validate(error.current)
        body = WorkoutConflictRead(detail=str(error), current=current)
        return JSONResponse(body.model_dump(mode="json"), status_code=409)
    except service.WorkoutError as error:
        raise _error(422, error) from None
    if saved.created:
        response.status_code = status.HTTP_201_CREATED
    return saved.workout


@router.delete("/{workout_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_workout(workout_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    service.delete(session, workout_id)
