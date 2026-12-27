import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.schemas.rule_run import (
    RuleRunCreate,
    RuleRunPreviewRead,
    RuleRunRead,
    RuleRunUndoRead,
)
from app.services import rule_runs as service

router = APIRouter(prefix="/rule-runs", tags=["rule-runs"])


@router.get("/preview", response_model=RuleRunPreviewRead)
def preview_run(session: Session = Depends(get_session)) -> RuleRunPreviewRead:
    """O que mudaria no histórico com as regras de hoje. Não grava nada."""
    return service.preview_run(session)


@router.post("", response_model=RuleRunRead, status_code=status.HTTP_201_CREATED)
def apply_run(data: RuleRunCreate, session: Session = Depends(get_session)) -> RuleRunRead:
    try:
        return service.apply_run(session, data.changes)
    except service.StalePreviewError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None


@router.get("", response_model=list[RuleRunRead])
def list_runs(session: Session = Depends(get_session)) -> list[RuleRunRead]:
    return service.list_runs(session)


@router.delete("/{run_id}", response_model=RuleRunUndoRead)
def undo_run(run_id: uuid.UUID, session: Session = Depends(get_session)) -> RuleRunUndoRead:
    try:
        return service.undo_run(session, run_id)
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error)) from None
    except service.NewerRunError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None
