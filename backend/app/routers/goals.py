import uuid
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Goal
from app.routers.dashboard import MonthParam, year_and_month
from app.schemas.goal import GoalCreate, GoalSaved, GoalsRead, GoalUpdate
from app.services import goals as service
from app.services.clock import get_today

router = APIRouter(prefix="/goals", tags=["goals"])


def _get_goal(session: Session, goal_id: uuid.UUID) -> Goal:
    goal = service.lock_goal(session, goal_id)
    if goal is None:
        raise HTTPException(status_code=404, detail="Meta não encontrada.")
    return goal


@router.get("", response_model=GoalsRead)
def list_goals(
    month: MonthParam = None,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> GoalsRead:
    """Progresso das metas no mês (`YYYY-MM`; sem ele, o atual) e nos períodos anteriores."""
    year, month_number = year_and_month(month, today)
    return service.list_goals(session, year=year, month=month_number, today=today)


@router.post("", response_model=GoalSaved, status_code=status.HTTP_201_CREATED)
def create_goal(
    data: GoalCreate,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> GoalSaved:
    try:
        goal = service.create_goal(
            session,
            kind=data.kind,
            period=data.period,
            category_id=data.category_id,
            amount=data.amount,
            starts_on=data.starts_on or today,
            today=today,
        )
    except service.GoalExistsError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
    except service.GoalError as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    return GoalSaved(id=goal.id)


@router.put("/{goal_id}", response_model=GoalSaved)
def update_goal(
    goal_id: uuid.UUID,
    data: GoalUpdate,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> GoalSaved:
    """Muda o valor a partir do período atual (ou de `starts_on`)."""
    goal = _get_goal(session, goal_id)
    service.set_amount(goal, data.amount, data.starts_on or today)
    session.commit()
    return GoalSaved(id=goal.id)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def end_goal(
    goal_id: uuid.UUID,
    today: date = Depends(get_today),
    session: Session = Depends(get_session),
) -> None:
    """Encerra a meta a partir do período atual; o histórico continua."""
    service.set_amount(_get_goal(session, goal_id), None, today)
    session.commit()
