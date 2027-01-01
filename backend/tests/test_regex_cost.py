"""Regras com regex têm custo limitado (#93): as caras demais são recusadas antes de rodar."""

import inspect
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.routers import imports
from app.seed import DEFAULT_RULES, seed_defaults
from app.services import rule_engine
from app.services.rule_engine import (
    InvalidRuleError,
    RuleInput,
    matches_all,
    validate_conditions,
)


def regex(value: str, field: str = "description") -> list[dict[str, str]]:
    return [{"field": field, "op": "regex", "value": value}]


# Só a validação: nenhum destes padrões é executado contra um texto.
@pytest.mark.parametrize(
    "pattern",
    [
        "(a+)+",
        "(a|ab)+",
        "(a?)+",
        "(a|ab)" * 20,
        "a*b*c*d*",
        ".*x.*y.*z",
        "a*(?=a*a*b)b*",
        r"(a)\1",
    ],
)
def test_expensive_patterns_are_refused(pattern: str) -> None:
    with pytest.raises(InvalidRuleError, match="complexa demais"):
        validate_conditions(regex(pattern))


@pytest.mark.parametrize(
    "pattern",
    [
        r"^farmácia\b",
        "uber|^99",
        ".",
        r"\d{3}",
        r"^loja .*filial \d+",
        "A.*B",
        r"ube?r ?eats?",
        "(?:loja|mercado) (?:central )?norte",
        "(a|b)+",
        "(ab)+",
        "(?:x y)*z",
        "(a|ab)" * 12,
        "A.*B.*C",
        "^(?!.*pix).*mercado",
    ],
)
def test_ordinary_patterns_are_accepted(pattern: str) -> None:
    validate_conditions(regex(pattern))


def test_every_default_rule_is_accepted() -> None:
    for _name, conditions, _category, _priority in DEFAULT_RULES:
        validate_conditions(conditions)


def test_the_known_people_rule_is_accepted(session: Session) -> None:
    people = [f"Pessoa Número {n}" for n in range(12)]
    seed_defaults(session, known_people=people)
    rule = session.scalars(select(Rule).where(Rule.name.like("Pessoas conhecidas%"))).one()

    validate_conditions(rule.conditions)


def test_a_regex_only_reads_the_start_of_a_huge_text() -> None:
    limit = rule_engine.MAX_REGEX_TEXT
    item = RuleInput(description="x" * limit + " PADARIA", amount=Decimal("-1"))

    assert not matches_all(item, regex("padaria"))
    assert matches_all(item, [{"field": "description", "op": "contains", "value": "padaria"}])


def test_import_routes_do_not_run_on_the_event_loop() -> None:
    assert not inspect.iscoroutinefunction(imports.preview_import)
    assert not inspect.iscoroutinefunction(imports.confirm_import_endpoint)


@pytest.fixture
def category_id(session: Session) -> str:
    seed_defaults(session)
    return str(session.scalars(select(Category.id).where(Category.name == "Lazer")).one())


def test_api_refuses_to_save_and_to_test_an_expensive_rule(
    client: TestClient, category_id: str
) -> None:
    body = {"name": "Cara", "conditions": regex("(a|ab)+"), "category_id": category_id}
    created = client.post("/rules", json=body)
    tried = client.post("/rules/test", json={"conditions": regex("(a|ab)+")})
    good = client.post("/rules", json=body | {"conditions": regex("ab")})
    edited = client.patch(f"/rules/{good.json()['id']}", json={"conditions": regex("(a|ab)+")})

    assert [created.status_code, tried.status_code, edited.status_code] == [422, 422, 422]
    assert "complexa demais" in created.json()["detail"]


def test_a_stored_expensive_rule_is_ignored_with_a_warning(
    client: TestClient, session: Session, category_id: str
) -> None:
    session.add(
        Rule(
            name="Antiga",
            priority=1,
            conditions=regex("(a|ab)+"),
            actions={"set_category": category_id},
        )
    )
    session.commit()
    account = client.post(
        "/accounts",
        json={
            "name": "Cartão",
            "institution": "nubank",
            "type": "credit_card",
            "closing_day": 3,
            "due_day": 10,
        },
    ).json()

    response = client.post(
        "/imports/preview",
        data={"account_id": account["id"]},
        files={"file": ("a.csv", 'date,title,amount\n2026-03-05,Netflix abab,"7,97"\n')},
    )
    listed = {rule["name"]: rule["problem"] for rule in client.get("/rules").json()}

    assert response.status_code == 200
    assert any("Antiga" in warning for warning in response.json()["warnings"])
    assert response.json()["rows"][0]["category_id"] not in (None, category_id)
    assert "complexa demais" in listed["Antiga"]
