from decimal import Decimal

from app.services.rule_engine import RuleInput, RuleSpec, apply_rules


def spec(conditions, actions, priority=10) -> RuleSpec:
    return RuleSpec(id="r1", priority=priority, conditions=conditions, actions=actions)


def item(description: str = "", bank_type: str = "") -> RuleInput:
    return RuleInput(description=description, amount=Decimal("-1.00"), bank_type=bank_type)


def test_rule_can_match_the_bank_type() -> None:
    rule = spec(
        [{"field": "bank_type", "op": "regex", "value": "^(Aplicacao|Resgate) RDB"}],
        {"set_category": "invest"},
    )

    assert apply_rules(item(bank_type="Aplicação RDB"), [rule]).category_id == "invest"
    assert apply_rules(item(bank_type="Resgate RDB"), [rule]).category_id == "invest"
    assert apply_rules(item(bank_type="Compra no débito"), [rule]).category_id is None


def test_bank_type_comparison_ignores_case_and_accents() -> None:
    rule = spec(
        [{"field": "bank_type", "op": "equals", "value": "aplicacao rdb"}], {"set_category": "x"}
    )

    assert apply_rules(item(bank_type="Aplicação RDB"), [rule]).category_id == "x"


def test_conditions_on_type_and_description_must_all_match() -> None:
    rule = spec(
        [
            {"field": "bank_type", "op": "equals", "value": "Pagamento de boleto efetuado"},
            {"field": "description", "op": "regex", "value": "^BANCO INTER S A$"},
        ],
        {"set_category": "transfer"},
    )
    boleto = item("BANCO INTER S A", "Pagamento de boleto efetuado")
    salary = item("ORION SISTEMAS - BANCO INTER S A (0077)", "Transferência recebida pelo Pix")
    other_boleto = item("BANCO INTER S A FILIAL", "Pagamento de boleto efetuado")

    assert apply_rules(boleto, [rule]).category_id == "transfer"
    assert apply_rules(salary, [rule]).category_id is None
    assert apply_rules(other_boleto, [rule]).category_id is None


def test_amount_condition_separates_outgoing_from_incoming() -> None:
    rule = spec(
        [
            {"field": "description", "op": "contains", "value": "FULANO"},
            {"field": "amount", "op": "lt", "value": "0"},
        ],
        {"set_category": "pix-pessoas"},
    )

    assert apply_rules(RuleInput("FULANO", Decimal("-5.00")), [rule]).category_id == "pix-pessoas"
    assert apply_rules(RuleInput("FULANO", Decimal("5.00")), [rule]).category_id is None


def test_bank_type_defaults_to_empty_for_formats_without_it() -> None:
    assert RuleInput(description="x", amount=Decimal("1")).bank_type == ""
