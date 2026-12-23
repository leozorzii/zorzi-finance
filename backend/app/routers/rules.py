import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Category, Rule
from app.schemas.rule import RuleRead, RuleWrite
from app.services.rule_engine import InvalidRuleError, validate_rule

router = APIRouter(prefix="/rules", tags=["rules"])


def _save(session: Session, rule: Rule, data: RuleWrite) -> Rule:
    try:
        validate_rule(data.conditions)
    except InvalidRuleError:
        raise HTTPException(
            status_code=422, detail="Condição ou expressão regular inválida."
        ) from None
    if session.get(Category, data.actions.set_category) is None:
        raise HTTPException(status_code=422, detail="Categoria inexistente.")
    other = select(Rule.id).where(Rule.name == data.name, Rule.id != rule.id)
    if session.scalar(other) is not None:
        raise HTTPException(status_code=409, detail="Já existe uma regra com esse nome.")

    rule.name = data.name
    rule.priority = data.priority
    rule.is_active = data.is_active
    rule.conditions = data.conditions
    rule.actions = data.actions.model_dump(mode="json")
    session.add(rule)
    session.commit()
    return rule


@router.post("", response_model=RuleRead, status_code=201)
def create_rule(data: RuleWrite, session: Session = Depends(get_session)) -> Rule:
    return _save(session, Rule(), data)


@router.put("/{rule_id}", response_model=RuleRead)
def update_rule(
    rule_id: uuid.UUID, data: RuleWrite, session: Session = Depends(get_session)
) -> Rule:
    rule = session.get(Rule, rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Regra não encontrada.")
    return _save(session, rule, data)
