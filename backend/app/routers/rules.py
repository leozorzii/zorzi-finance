import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Rule
from app.schemas.rule import (
    RuleCreate,
    RuleOrder,
    RuleRead,
    RuleTest,
    RuleTestRead,
    RuleUpdate,
)
from app.services import rules as service
from app.services.rule_engine import InvalidRuleError

router = APIRouter(prefix="/rules", tags=["rules"])


def _get_rule(session: Session, rule_id: uuid.UUID) -> Rule:
    rule = service.get_rule(session, rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Regra não encontrada.")
    return rule


def _invalid(error: InvalidRuleError) -> HTTPException:
    return HTTPException(status_code=422, detail=f"Regra inválida: {error}.")


@router.get("", response_model=list[RuleRead])
def list_rules(session: Session = Depends(get_session)) -> list[RuleRead]:
    return service.to_read(session, service.list_rules(session))


@router.post("", response_model=RuleRead, status_code=status.HTTP_201_CREATED)
def create_rule(data: RuleCreate, session: Session = Depends(get_session)) -> RuleRead:
    """Cria a regra no topo da lista. Vale para as próximas importações."""
    try:
        rule = service.create_rule(session, data)
    except InvalidRuleError as error:
        raise _invalid(error) from None
    return service.to_read(session, [rule])[0]


@router.post("/test", response_model=RuleTestRead)
def try_rule(data: RuleTest, session: Session = Depends(get_session)) -> RuleTestRead:
    """Mostra quantos lançamentos já salvos a regra atinge. Não grava nada."""
    try:
        return service.try_rule(session, data.conditions, data.category_id)
    except InvalidRuleError as error:
        raise _invalid(error) from None


@router.put("/order", response_model=list[RuleRead])
def reorder_rules(data: RuleOrder, session: Session = Depends(get_session)) -> list[RuleRead]:
    try:
        return service.to_read(session, service.reorder_rules(session, data.ids))
    except service.StaleOrderError as error:
        raise HTTPException(status_code=409, detail=str(error)) from None


@router.patch("/{rule_id}", response_model=RuleRead)
def update_rule(
    rule_id: uuid.UUID, data: RuleUpdate, session: Session = Depends(get_session)
) -> RuleRead:
    try:
        rule = service.update_rule(session, _get_rule(session, rule_id), data)
    except InvalidRuleError as error:
        session.rollback()
        raise _invalid(error) from None
    return service.to_read(session, [rule])[0]


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(rule_id: uuid.UUID, session: Session = Depends(get_session)) -> None:
    service.delete_rule(session, _get_rule(session, rule_id))
