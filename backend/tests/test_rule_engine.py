from decimal import Decimal

import pytest

from app.services.rule_engine import InvalidRuleError, RuleInput, RuleSpec, apply_rules


def tx(description: str = "Uber Uber *Trip Help.U", amount: str = "-9.94") -> RuleInput:
    return RuleInput(description=description, amount=Decimal(amount))


def rule(
    conditions: list[dict],
    category: str = "cat-1",
    priority: int = 100,
    rule_id: str = "r1",
    active: bool = True,
) -> RuleSpec:
    return RuleSpec(
        id=rule_id,
        priority=priority,
        conditions=conditions,
        actions={"set_category": category},
        is_active=active,
    )


def cond(op: str, value, field: str = "description") -> dict:
    return {"field": field, "op": op, "value": value}


def test_contains_matches_ignoring_case_and_accents() -> None:
    result = apply_rules(tx("Padaria Atenção"), [rule([cond("contains", "atencao")])])

    assert result.category_id == "cat-1"
    assert result.rule_id == "r1"


def test_no_matching_rule_returns_empty_result() -> None:
    result = apply_rules(tx("Mercado"), [rule([cond("contains", "uber")])])

    assert result.category_id is None
    assert result.rule_id is None


def test_equals_requires_full_normalized_match() -> None:
    rules = [rule([cond("equals", "pagamento recebido")])]

    assert apply_rules(tx("Pagamento  Recebido"), rules).category_id == "cat-1"
    assert apply_rules(tx("Pagamento recebido hoje"), rules).category_id is None


def test_starts_with() -> None:
    rules = [rule([cond("starts_with", "99")])]

    assert apply_rules(tx("99*"), rules).category_id == "cat-1"
    assert apply_rules(tx("Loja 99"), rules).category_id is None


def test_regex_alternation_and_anchor() -> None:
    rules = [rule([cond("regex", "uber|^99")])]

    assert apply_rules(tx("Uber Uber *Trip"), rules).category_id == "cat-1"
    assert apply_rules(tx("99*"), rules).category_id == "cat-1"
    assert apply_rules(tx("Loja 99"), rules).category_id is None


def test_amount_comparisons() -> None:
    big = rule([cond("lt", "-100", field="amount")])

    assert apply_rules(tx(amount="-150.00"), [big]).category_id == "cat-1"
    assert apply_rules(tx(amount="-50.00"), [big]).category_id is None


def test_all_conditions_must_match() -> None:
    both = rule([cond("contains", "uber"), cond("lt", "-10", field="amount")])

    assert apply_rules(tx("Uber", "-20.00"), [both]).category_id == "cat-1"
    assert apply_rules(tx("Uber", "-5.00"), [both]).category_id is None


def test_lower_priority_number_wins() -> None:
    rules = [
        rule([cond("contains", "uber")], category="late", priority=200, rule_id="late"),
        rule([cond("contains", "uber")], category="early", priority=10, rule_id="early"),
    ]

    result = apply_rules(tx(), rules)

    assert result.category_id == "early"
    assert result.rule_id == "early"


def test_inactive_rules_are_ignored() -> None:
    rules = [rule([cond("contains", "uber")], active=False)]

    assert apply_rules(tx(), rules).category_id is None


def test_rule_without_conditions_never_matches() -> None:
    assert apply_rules(tx(), [rule([])]).category_id is None


def test_amount_is_never_compared_as_float() -> None:
    rules = [rule([cond("eq", "-0.10", field="amount")])]

    assert apply_rules(tx(amount="-0.10"), rules).category_id == "cat-1"


@pytest.mark.parametrize(
    "bad_condition",
    [
        {"field": "banana", "op": "contains", "value": "x"},
        {"field": "description", "op": "banana", "value": "x"},
        {"field": "description", "op": "lt", "value": "5"},  # operador numérico em texto
        {"field": "amount", "op": "contains", "value": "5"},  # operador de texto em valor
        {"field": "description", "op": "regex", "value": "("},  # regex inválida
        {"field": "amount", "op": "lt", "value": "abc"},  # número inválido
        {"op": "contains", "value": "x"},  # falta o campo
    ],
)
def test_invalid_condition_raises(bad_condition: dict) -> None:
    with pytest.raises(InvalidRuleError):
        apply_rules(tx(), [rule([bad_condition])])


def test_engine_does_not_mutate_its_inputs() -> None:
    rules = [rule([cond("contains", "uber")])]
    snapshot = [dict(c) for c in rules[0].conditions]

    apply_rules(tx(), rules)

    assert rules[0].conditions == snapshot
