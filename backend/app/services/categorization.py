"""Escolhe a categoria de um lançamento: carrega as regras do banco e aplica o motor.

É usado na importação e ao reaplicar regras no histórico, para as duas darem o mesmo resultado.
"""

import logging
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.seed import FALLBACK_CATEGORY, INCOME_CATEGORY, TRANSFER_CATEGORY
from app.services.rule_engine import RuleInput, RuleResult, RuleSpec, apply_rules, split_valid_rules

logger = logging.getLogger("zorzi")


@dataclass(frozen=True)
class RuleSet:
    """Tudo o que é preciso para categorizar, lido do banco uma vez só."""

    rules: list[RuleSpec]
    default_ids: dict[str, str]  # nome original da categoria padrão -> id
    warnings: list[str]  # regras quebradas que ficaram de fora


def to_spec(rule: Rule) -> RuleSpec:
    return RuleSpec(
        id=str(rule.id),
        priority=rule.priority,
        conditions=rule.conditions,
        actions=rule.actions,
        is_active=rule.is_active,
        name=rule.name,
    )


def load_rule_set(session: Session) -> RuleSet:
    stored = session.execute(select(Category.id, Category.seed_key)).all()
    category_ids = {str(row.id) for row in stored}
    default_ids = {row.seed_key: str(row.id) for row in stored if row.seed_key is not None}
    active = select(Rule).where(Rule.is_active, Rule.deleted_at.is_(None))
    specs = [
        to_spec(rule)
        for rule in session.scalars(active.order_by(Rule.priority, Rule.created_at, Rule.id))
    ]
    rules, problems = split_valid_rules(specs, category_ids)
    names = {spec.id: spec.name for spec in specs}
    for rule_id in problems:
        logger.warning("Regra %s ignorada: está inválida.", rule_id)
    warnings = [
        f'A regra "{names[rule_id]}" foi ignorada: {reason}. Corrija em Regras.'
        for rule_id, reason in problems.items()
    ]
    return RuleSet(rules=rules, default_ids=default_ids, warnings=warnings)


def categorize(
    item: RuleInput, *, account_type: str, bill_payment: bool, rule_set: RuleSet
) -> RuleResult:
    """Devolve a categoria e a regra que decidiu (`rule_id` None = categoria de reserva).

    Todo lançamento sai com uma categoria nomeada.
    """
    if bill_payment:
        # Pagamento de fatura é movimento entre contas do próprio usuário: nunca é gasto.
        return RuleResult(category_id=rule_set.default_ids.get(TRANSFER_CATEGORY))
    result = apply_rules(item, rule_set.rules)
    if result.category_id is not None:
        return result
    if account_type == "checking" and item.amount > 0:
        # Entrada em conta corrente sem regra (salário, Pix recebido): conta como renda.
        return RuleResult(category_id=rule_set.default_ids.get(INCOME_CATEGORY))
    return RuleResult(category_id=rule_set.default_ids.get(FALLBACK_CATEGORY))
