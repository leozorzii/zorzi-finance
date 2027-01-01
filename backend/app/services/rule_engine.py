"""Motor de regras de categorização: função pura, sem acesso ao banco.

Uma regra tem `conditions` (lista; TODAS precisam bater) e `actions`: `set_category` (id da
categoria). Campos de condição: `description`, `bank_type` (tipo informado pelo banco) e `amount`.
Exemplo:
    conditions = [{"field": "description", "op": "contains", "value": "UBER"}]
    actions = {"set_category": "<id da categoria>"}

As regras são avaliadas em ordem de `priority` (menor primeiro) e a primeira que bate vence.
Texto é comparado normalizado (maiúsculas, sem acentos); valores numéricos usam Decimal.
Em `regex`, acento e caixa também não importam: o padrão perde os acentos antes de comparar.
Uma regex só lê os primeiros `MAX_REGEX_TEXT` caracteres, e padrões caros demais são recusados
(`services/regex_cost.py`): sem isso, uma regra poderia travar a API.

`apply_rules` confia que as regras são válidas. Quem grava uma regra chama `validate_conditions`
antes; quem lê do banco separa as quebradas com `split_valid_rules`.
"""

import re
from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from typing import Any

from app.services.regex_cost import max_paths
from app.services.text import normalize_text, strip_accents

MAX_VALUE_LENGTH = 300
# Folga sobre as descrições de um extrato, que passam pouco de 150 caracteres.
MAX_REGEX_TEXT = 300
# Calibrado para aceitar dois trechos abertos (`A.*B.*C`) e manter cada comparação abaixo de 1 s.
MAX_REGEX_PATHS = 30_000_000


class InvalidRuleError(ValueError):
    """A regra está mal formada. A mensagem é em pt-BR e pode ser mostrada ao usuário."""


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
    name: str = ""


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


def apply_rules(item: RuleInput, rules: Sequence[RuleSpec]) -> RuleResult:
    """Devolve o resultado da primeira regra ativa que bate, ou um resultado vazio."""
    for rule in sorted(rules, key=lambda r: r.priority):
        if rule.is_active and matches_all(item, rule.conditions):
            return RuleResult(category_id=rule.actions.get("set_category"), rule_id=rule.id)
    return RuleResult()


def matches_all(item: RuleInput, conditions: Sequence[dict[str, Any]]) -> bool:
    """O lançamento atende a TODAS as condições? Lista vazia nunca atende."""
    return bool(conditions) and all(_matches(item, condition) for condition in conditions)


def validate_conditions(conditions: Any) -> None:
    """Levanta `InvalidRuleError` se alguma condição não puder ser avaliada."""
    if not isinstance(conditions, list) or not conditions:
        raise InvalidRuleError("a regra precisa de pelo menos uma condição")
    for condition in conditions:
        if not isinstance(condition, dict):
            raise InvalidRuleError("condição em formato inválido")
        value = condition.get("value")
        if not isinstance(value, str | int | Decimal) or not str(value).strip():
            raise InvalidRuleError("a condição está sem valor")
        if len(str(value)) > MAX_VALUE_LENGTH:
            raise InvalidRuleError(f"o valor da condição passa de {MAX_VALUE_LENGTH} caracteres")
        # Avaliar contra um lançamento qualquer exercita campo, operador, regex e número.
        _matches(RuleInput(description="", amount=Decimal(0)), condition)


def split_valid_rules(
    rules: Sequence[RuleSpec], valid_category_ids: Collection[str]
) -> tuple[list[RuleSpec], dict[str, str]]:
    """Separa as regras utilizáveis das quebradas: (válidas, {id da regra: motivo})."""
    valid: list[RuleSpec] = []
    problems: dict[str, str] = {}
    for rule in rules:
        try:
            validate_conditions(rule.conditions)
            if not isinstance(rule.actions, dict):
                raise InvalidRuleError("ação em formato inválido")
            if rule.actions.get("set_category") not in valid_category_ids:
                raise InvalidRuleError("a categoria da regra não existe mais")
        except InvalidRuleError as error:
            problems[rule.id] = str(error)
        else:
            valid.append(rule)
    return valid, problems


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
        return _compile(str(value)).search(text[:MAX_REGEX_TEXT]) is not None
    if op not in _TEXT_OPS:
        raise InvalidRuleError(f"operador inválido para texto: {op!r}")
    return _TEXT_OPS[op](text, normalize_text(str(value)))


@lru_cache(maxsize=256)
def _compile(pattern: str) -> re.Pattern[str]:
    source = strip_accents(pattern)
    try:
        compiled = re.compile(source, re.IGNORECASE)
    except (re.error, OverflowError, RecursionError):
        raise InvalidRuleError("expressão regular inválida") from None
    try:
        cost = max_paths(source, re.IGNORECASE, MAX_REGEX_TEXT, MAX_REGEX_PATHS)
    except (ValueError, RecursionError):
        cost = MAX_REGEX_PATHS + 1  # o que não dá para medir também é recusado
    if cost > MAX_REGEX_PATHS:
        raise InvalidRuleError(
            "expressão regular complexa demais: simplifique as repetições "
            "(e tire o `.*` do começo e do fim, que não é necessário)"
        )
    return compiled


def _match_number(amount: Decimal, op: Any, value: Any) -> bool:
    if op not in _NUMBER_OPS:
        raise InvalidRuleError(f"operador inválido para valor: {op!r}")
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise InvalidRuleError(f"número inválido: {value!r}") from None
    if not number.is_finite():
        raise InvalidRuleError(f"número inválido: {value!r}")
    return _NUMBER_OPS[op](amount, number)
