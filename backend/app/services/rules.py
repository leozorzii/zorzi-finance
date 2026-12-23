"""Cadastro das regras de categorização. Quem decide se uma regra casa é o `rule_engine`."""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Category, Rule, Transaction
from app.schemas.rule import RuleCreate, RuleRead, RuleTestRead, RuleTestSample, RuleUpdate
from app.seed import rule_is_untouched, sign_rule
from app.services.categorization import to_spec
from app.services.rule_engine import (
    InvalidRuleError,
    RuleInput,
    matches_all,
    split_valid_rules,
    validate_conditions,
)

MAX_SAMPLES = 8
PRIORITY_STEP = 10


class StaleOrderError(Exception):
    """A lista de regras mudou desde que a tela foi aberta."""

    def __init__(self) -> None:
        super().__init__("As regras mudaram enquanto você reordenava. Recarregue a lista.")


def list_rules(session: Session) -> list[Rule]:
    """Regras na ordem em que são avaliadas (a primeira que casa vence)."""
    query = select(Rule).where(Rule.deleted_at.is_(None))
    return list(session.scalars(query.order_by(Rule.priority, Rule.created_at, Rule.id)))


def get_rule(session: Session, rule_id: uuid.UUID) -> Rule | None:
    rule = session.get(Rule, rule_id)
    return rule if rule is not None and rule.deleted_at is None else None


def to_read(session: Session, rules: Sequence[Rule]) -> list[RuleRead]:
    category_ids = {str(cid) for cid in session.scalars(select(Category.id))}
    _valid, problems = split_valid_rules([to_spec(rule) for rule in rules], category_ids)
    return [
        RuleRead(
            id=rule.id,
            name=rule.name,
            conditions=rule.conditions,
            category_id=(rule.actions or {}).get("set_category"),
            is_active=rule.is_active,
            origin=_origin(rule),
            problem=problems.get(str(rule.id)),
        )
        for rule in rules
    ]


def _origin(rule: Rule) -> str:
    if rule.seed_key is None:
        return "user"
    return "default" if rule_is_untouched(rule) else "edited"


def create_rule(session: Session, data: RuleCreate) -> Rule:
    """A regra nova entra no topo: quem cria uma regra quer que ela vença as que já existem."""
    validate_conditions(data.conditions)
    _check_category(session, data.category_id)
    first = session.scalar(select(func.min(Rule.priority)).where(Rule.deleted_at.is_(None)))
    rule = Rule(
        name=data.name,
        priority=PRIORITY_STEP if first is None else first - 1,
        conditions=data.conditions,
        actions={"set_category": str(data.category_id)},
        is_active=data.is_active,
    )
    session.add(rule)
    session.commit()
    return rule


def update_rule(session: Session, rule: Rule, data: RuleUpdate) -> Rule:
    # A assinatura do seed não é refeita: é assim que ele percebe que a regra foi editada.
    if data.conditions is not None:
        validate_conditions(data.conditions)
        rule.conditions = data.conditions
    if data.category_id is not None:
        _check_category(session, data.category_id)
        rule.actions = {"set_category": str(data.category_id)}
    if data.name is not None:
        rule.name = data.name
    if data.is_active is not None:
        rule.is_active = data.is_active
    session.commit()
    return rule


def delete_rule(session: Session, rule: Rule) -> None:
    if rule.seed_key is None:
        session.delete(rule)
    else:
        rule.deleted_at = datetime.now(UTC)  # some da lista, e o seed sabe que não deve recriar
    session.commit()


def reorder_rules(session: Session, ids: Sequence[uuid.UUID]) -> list[Rule]:
    """Grava a nova ordem. `ids` precisa ser a lista completa, sem repetir."""
    rules = {rule.id: rule for rule in list_rules(session)}
    if len(ids) != len(rules) or set(ids) != set(rules):
        raise StaleOrderError
    for position, rule_id in enumerate(ids, start=1):
        rule = rules[rule_id]
        untouched = rule.seed_key is not None and rule_is_untouched(rule)
        rule.priority = position * PRIORITY_STEP
        rule.priority_edited = True
        if untouched:
            sign_rule(rule)  # mudou só a ordem: o conteúdo continua sendo do seed
    session.commit()
    return list_rules(session)


def try_rule(
    session: Session, conditions: list[dict[str, Any]], category_id: uuid.UUID | None
) -> RuleTestRead:
    """Quais lançamentos já salvos atendem às condições? Não grava nada.

    Olha só para esta regra: na importação, uma regra acima dela pode vencer antes.
    """
    validate_conditions(conditions)
    matched = [
        row
        for row in session.execute(
            select(
                Transaction.id,
                Transaction.date,
                Transaction.description,
                Transaction.bank_type,
                Transaction.amount,
                Transaction.category_id,
            ).order_by(Transaction.date.desc(), Transaction.id)
        )
        if matches_all(
            RuleInput(row.description, Decimal(row.amount), row.bank_type or ""), conditions
        )
    ]
    return RuleTestRead(
        matched=len(matched),
        already_in_category=(
            None if category_id is None else sum(row.category_id == category_id for row in matched)
        ),
        samples=[RuleTestSample(**row._mapping) for row in matched[:MAX_SAMPLES]],
    )


def _check_category(session: Session, category_id: uuid.UUID) -> None:
    if session.get(Category, category_id) is None:
        raise InvalidRuleError("a categoria escolhida não existe")
