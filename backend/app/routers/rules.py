import uuid

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_session
from app.models import Category, Rule, Transaction
from app.models.rule import CustomizedDefault
from app.schemas.rule import RuleRead, RuleWrite
from app.seed import DEFAULT_RULES, KNOWN_PEOPLE_RULE
from app.services.rule_engine import (
    InvalidRuleError,
    RuleInput,
    RuleSpec,
    apply_rules,
    validate_rule,
)

router = APIRouter(prefix="/rules", tags=["rules"])


DEFAULT_NAMES = {name for name, *_ in DEFAULT_RULES} | {KNOWN_PEOPLE_RULE}


def _remember(session: Session, name: str) -> None:
    if name in DEFAULT_NAMES and not session.get(CustomizedDefault, name):
        session.add(CustomizedDefault(name=name))


def _validate(session: Session, data: RuleWrite) -> None:
    try:
        validate_rule(data.conditions)
    except InvalidRuleError:
        raise HTTPException(
            status_code=422, detail="Condição ou expressão regular inválida."
        ) from None
    if session.get(Category, data.actions.set_category) is None:
        raise HTTPException(status_code=422, detail="Categoria inexistente.")


def _save(session: Session, rule: Rule, data: RuleWrite) -> Rule:
    _validate(session, data)
    other = select(Rule.id).where(Rule.name == data.name, Rule.id != rule.id)
    if session.scalar(other) is not None:
        raise HTTPException(status_code=409, detail="Já existe uma regra com esse nome.")

    if rule.id:
        _remember(session, rule.name)
    if rule.name != data.name:
        _remember(session, data.name)
    rule.name = data.name
    rule.priority = data.priority
    rule.is_active = data.is_active
    rule.conditions = data.conditions
    rule.actions = data.actions.model_dump(mode="json")
    session.add(rule)
    session.commit()
    return rule


@router.get("", response_model=list[RuleRead])
def list_rules(session: Session = Depends(get_session)) -> list[Rule]:
    return list(session.scalars(select(Rule).order_by(Rule.priority, Rule.created_at, Rule.id)))


@router.post("/test")
def test_rule(data: RuleWrite, session: Session = Depends(get_session)) -> dict:
    _validate(session, data)
    spec = RuleSpec(
        "test", data.priority, data.conditions, {"set_category": str(data.actions.set_category)}
    )
    query = select(Transaction.description, Transaction.amount, Transaction.bank_type)
    count = sum(
        1
        for description, amount, kind in session.execute(query.execution_options(yield_per=500))
        if apply_rules(RuleInput(description, amount, kind or ""), [spec]).rule_id
    )
    return {"matches": count}


@router.put("/order")
def reorder(ids: list[uuid.UUID], session: Session = Depends(get_session)) -> dict:
    rules = {r.id: r for r in list_rules(session)}
    if len(ids) != len(rules) or set(ids) != set(rules):
        raise HTTPException(409, "A lista de regras mudou. Atualize a página.")
    for index, rid in enumerate(ids, 1):
        rule = rules[rid]
        if rule.priority != index * 10:
            _remember(session, rule.name)
            rule.priority = index * 10
    session.commit()
    return {"updated": len(ids)}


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


@router.delete("/{rule_id}")
def delete_rule(rule_id: uuid.UUID, session: Session = Depends(get_session)) -> dict:
    rule = session.get(Rule, rule_id)
    if rule is None:
        raise HTTPException(404, "Regra não encontrada.")
    _remember(session, rule.name)
    session.delete(rule)
    session.commit()
    return {"deleted": True}
