"""Motor de regras de categorização: função pura, sem acesso ao banco.

Uma regra tem `conditions` (lista; TODAS precisam bater) e `actions`: `set_category` (id da
categoria). Campos de condição: `description`, `bank_type` (tipo informado pelo banco) e `amount`.
Exemplo:
    conditions = [{"field": "description", "op": "contains", "value": "UBER"}]
    actions = {"set_category": "<id da categoria>"}

As regras são avaliadas em ordem de `priority` (menor primeiro) e a primeira que bate vence.
Texto é comparado normalizado (maiúsculas, sem acentos); valores numéricos usam Decimal.
Em `regex`, escreva o padrão sem acentos: o texto já foi normalizado (caixa tanto faz).
"""

import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Any

from app.services.text import normalize_text


class InvalidRuleError(ValueError):
    """A regra está mal formada (campo, operador ou valor inválido)."""


@dataclass(frozen=True)
class RuleInput:
    """O que o motor enxerga de um lançamento."""

    description: str
    amount: Decimal
    bank_type: str = ""  # tipo do lançamento segundo o banco (vazio nos formatos sem ele)


@dataclass(frozen=True)
class RuleSpec:
    id: str
    priority: int
    conditions: Sequence[dict[str, Any]]
    actions: dict[str, Any]
    is_active: bool = True


@dataclass(frozen=True)
class RuleResult:
    category_id: str | None = None
    rule_id: str | None = None


_TEXT_OPS: dict[str, Callable[[str, str], bool]] = {
    "contains": lambda text, value: value in text,
    "equals": lambda text, value: text == value,
    "starts_with": lambda text, value: text.startswith(value),
    "ends_with": lambda text, value: text.endswith(value),
}
_NUMBER_OPS: dict[str, Callable[[Decimal, Decimal], bool]] = {
    "eq": lambda a, b: a == b,
    "lt": lambda a, b: a < b,
    "lte": lambda a, b: a <= b,
    "gt": lambda a, b: a > b,
    "gte": lambda a, b: a >= b,
}


def validate_rule(conditions: object) -> None:
    """Verifica todas as condições, inclusive após uma que não casa."""
    if not isinstance(conditions, list) or not conditions:
        raise InvalidRuleError("Adicione uma condição.")
    sample = RuleInput("", Decimal(0))
    for condition in conditions:
        if not isinstance(condition, dict) or not isinstance(condition.get("op"), str):
            raise InvalidRuleError("Condição inválida.")
        value = condition.get("value")
        if not isinstance(value, (str, int)) or not str(value).strip():
            raise InvalidRuleError("Informe o valor da condição.")
        _matches(sample, condition)


def apply_rules(item: RuleInput, rules: Sequence[RuleSpec]) -> RuleResult:
    """Devolve o resultado da primeira regra ativa que bate, ou um resultado vazio."""
    for rule in sorted(rules, key=lambda r: r.priority):
        if not rule.is_active or not rule.conditions:
            continue
        if all(_matches(item, condition) for condition in rule.conditions):
            return RuleResult(category_id=rule.actions.get("set_category"), rule_id=rule.id)
    return RuleResult()


def _matches(item: RuleInput, condition: dict[str, Any]) -> bool:
    field, op, value = condition.get("field"), condition.get("op"), condition.get("value")
    if field == "description":
        return _match_text(normalize_text(item.description), op, value)
    if field == "bank_type":
        return _match_text(normalize_text(item.bank_type), op, value)
    if field == "amount":
        return _match_number(item.amount, op, value)
    raise InvalidRuleError(f"campo desconhecido: {field!r}")


def _match_text(text: str, op: Any, value: Any) -> bool:
    if op == "regex":
        try:
            return re.search(str(value), text, re.IGNORECASE) is not None
        except (re.error, OverflowError, RecursionError) as error:
            raise InvalidRuleError(f"regex inválida: {error}") from None
    if op not in _TEXT_OPS:
        raise InvalidRuleError(f"operador inválido para texto: {op!r}")
    return _TEXT_OPS[op](text, normalize_text(str(value)))


def _match_number(amount: Decimal, op: Any, value: Any) -> bool:
    if op not in _NUMBER_OPS:
        raise InvalidRuleError(f"operador inválido para valor: {op!r}")
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise InvalidRuleError(f"número inválido: {value!r}") from None
    if not number.is_finite():
        raise InvalidRuleError("Valor inválido.")
    return _NUMBER_OPS[op](amount, number)
