"""Criar, renomear, recolorir e excluir categorias (spec 0064)."""

import json
import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import func, select

from app.models import (
    Account,
    Category,
    FixedExpense,
    Goal,
    Rule,
    RuleRun,
    RuleRunChange,
    Transaction,
)
from app.seed import SeedGoal, seed_defaults
from app.services import categories as service
from app.services.categorization import categorize, load_rule_set
from app.services.rule_engine import RuleInput

TODAY = date(2026, 12, 10)


@pytest.fixture(autouse=True)
def seeded(session):
    seed_defaults(session, today=TODAY)


def by_name(session, name: str) -> Category:
    return session.scalars(select(Category).where(Category.name == name)).one()


def create(client, name: str = "Moradia", color: str = "tag-3"):
    return client.post("/categories", json={"name": name, "color": color})


def names(client) -> list[str]:
    return [category["name"] for category in client.get("/categories").json()]


def add_transaction(session, category: Category) -> Transaction:
    account = Account(name="Conta", type="checking", institution="nubank")
    session.add(account)
    session.flush()
    transaction = Transaction(
        account_id=account.id,
        category_id=category.id,
        date=TODAY,
        effective_date=TODAY,
        description="Loja Exemplo",
        amount=Decimal("-10.00"),
        type="debit",
        source="manual",
        dedup_hash=uuid.uuid4().hex,
    )
    session.add(transaction)
    session.commit()
    return transaction


def test_create_an_expense_category(client):
    response = create(client, "  Impostos   e taxas ", "tag-6")

    assert response.status_code == 201
    body = response.json()
    assert body["name"] == "Impostos e taxas"
    assert (body["kind"], body["color"], body["is_default"]) == ("expense", "tag-6", False)
    assert "Impostos e taxas" in names(client)


def test_default_categories_are_flagged(client):
    flags = {c["name"]: c["is_default"] for c in client.get("/categories").json()}

    assert flags["Outros"] and flags["Delivery"]


def test_new_category_takes_goals_rules_and_transactions(client, session):
    category_id = create(client).json()["id"]
    transaction = add_transaction(session, by_name(session, "Outros"))

    rule = {
        "name": "Aluguel",
        "conditions": [{"field": "description", "op": "contains", "value": "ALUGUEL"}],
        "category_id": category_id,
    }
    goal = {"kind": "category", "period": "month", "category_id": category_id, "amount": "900.00"}
    path = f"/transactions/{transaction.id}/category"

    assert client.post("/rules", json=rule).status_code == 201
    assert client.post("/goals", json=goal).status_code == 201
    assert client.patch(path, json={"category_id": category_id}).status_code == 200


@pytest.mark.parametrize("name", ["saude", "SAÚDE", "  Saúde  ", "transporte   por app"])
def test_a_name_that_already_exists_is_refused(client, name):
    response = create(client, name)

    assert response.status_code == 409
    assert "Já existe uma categoria" in response.json()["detail"]


def test_renaming_to_an_existing_name_is_refused(client, session):
    category_id = create(client).json()["id"]

    response = client.patch(f"/categories/{category_id}", json={"name": "lazer"})

    assert response.status_code == 409
    assert by_name(session, "Moradia")


def test_case_and_accent_of_the_own_name_can_change(client, session):
    saude = by_name(session, "Saúde")

    response = client.patch(f"/categories/{saude.id}", json={"name": "SAUDE"})

    assert response.status_code == 200
    assert response.json()["name"] == "SAUDE"


@pytest.mark.parametrize(
    "body",
    [
        {"name": "   ", "color": "tag-1"},
        {"name": "x" * 41, "color": "tag-1"},
        {"name": "Casa\u200b", "color": "tag-1"},
        {"name": "\u0301", "color": "tag-1"},
        {"name": "Casa", "color": "tag-15"},
        {"name": "Casa", "color": "#ff0000"},
        {"name": "Casa"},
        {"name": "Casa", "color": "tag-1", "kind": "income"},
    ],
)
def test_invalid_data_is_refused(client, body):
    assert client.post("/categories", json=body).status_code == 422


@pytest.mark.parametrize("body", [{"kind": "income"}, {"name": None}, {"color": None}, {}])
def test_invalid_change_is_refused(client, session, body):
    lazer = by_name(session, "Lazer")

    assert client.patch(f"/categories/{lazer.id}", json=body).status_code == 422


def test_unknown_category(client):
    path = f"/categories/{uuid.uuid4()}"

    assert client.patch(path, json={"name": "Casa"}).status_code == 404
    assert client.delete(path).status_code == 404


def test_seed_neither_recreates_nor_undoes_a_renamed_default(client, session):
    delivery = by_name(session, "Delivery")
    client.patch(f"/categories/{delivery.id}", json={"name": "Comida em casa", "color": "tag-2"})
    rules_before = {r.seed_key: r.actions for r in session.scalars(select(Rule))}
    total = session.scalar(select(func.count()).select_from(Category))

    seed_defaults(session, today=TODAY)

    session.refresh(delivery)
    assert (delivery.name, delivery.color) == ("Comida em casa", "tag-2")
    assert session.scalar(select(func.count()).select_from(Category)) == total
    assert {r.seed_key: r.actions for r in session.scalars(select(Rule))} == rules_before


def test_a_new_category_with_the_old_default_name_is_not_the_default(client, session):
    delivery = by_name(session, "Delivery")
    client.patch(f"/categories/{delivery.id}", json={"name": "Comida em casa"})
    assert create(client, "Delivery").status_code == 201

    seed_defaults(session, today=TODAY)
    seed_defaults(session, today=TODAY)

    rule = session.scalars(select(Rule).where(Rule.seed_key == "Delivery")).one()
    assert rule.actions == {"set_category": str(delivery.id)}
    assert by_name(session, "Delivery").seed_key is None


@pytest.mark.parametrize(
    ("original", "bill_payment", "account_type", "amount"),
    [
        ("Outros", False, "credit_card", "-1.00"),
        ("Renda", False, "checking", "1.00"),
        ("Transferência interna", True, "checking", "-1.00"),
    ],
)
def test_renamed_reserve_categories_are_still_used(
    client, session, original, bill_payment, account_type, amount
):
    category = by_name(session, original)
    client.patch(f"/categories/{category.id}", json={"name": "Nome novo"})

    result = categorize(
        RuleInput("zzz", Decimal(amount), ""),
        account_type=account_type,
        bill_payment=bill_payment,
        rule_set=load_rule_set(session),
    )

    assert result.category_id == str(category.id)


def test_seed_goal_follows_a_renamed_default(client, session):
    delivery = by_name(session, "Delivery")
    client.patch(f"/categories/{delivery.id}", json={"name": "Comida em casa"})
    goals = [SeedGoal("category", "week", "Delivery", Decimal("50.00"))]

    seed_defaults(session, goals=goals, today=TODAY)

    assert session.scalars(select(Goal)).one().category_id == delivery.id


def test_seed_goal_of_a_category_that_is_gone_is_skipped(session, caplog):
    goals = [SeedGoal("category", "month", "Nome sigiloso", Decimal("50.00"))]

    seed_defaults(session, goals=goals, today=TODAY)

    assert session.scalars(select(Goal)).all() == []
    assert "categoria" in caplog.text and "sigiloso" not in caplog.text


def test_delete_an_unused_category(client):
    category_id = create(client).json()["id"]

    assert client.delete(f"/categories/{category_id}").status_code == 204
    assert "Moradia" not in names(client)


def test_a_default_category_is_never_deleted(client, session):
    lazer = by_name(session, "Lazer")

    response = client.delete(f"/categories/{lazer.id}")

    assert response.status_code == 409
    assert "padrão" in response.json()["detail"]
    assert "Lazer" in names(client)


def use_in_transaction(session, category):
    add_transaction(session, category)


def use_in_rule(session, category):
    actions = {"set_category": str(category.id)}
    session.add(Rule(name="Minha", conditions=[], actions=actions, is_active=False))


def use_in_goal(session, category):
    scope = f"category:month:{category.id}"
    session.add(Goal(scope=scope, kind="category", period="month", category_id=category.id))


def use_in_fixed_expense(session, category):
    session.add(FixedExpense(name="Aluguel", category_id=category.id))


def use_in_rule_run(session, category):
    transaction = add_transaction(session, by_name(session, "Outros"))
    run = RuleRun()
    run.changes.append(
        RuleRunChange(
            transaction_id=transaction.id,
            old_category_id=category.id,
            new_category_id=by_name(session, "Lazer").id,
            old_exclude_from_reports=False,
            old_chosen_by_user=None,
        )
    )
    session.add(run)


@pytest.mark.parametrize(
    ("use", "where"),
    [
        (use_in_transaction, "lançamento"),
        (use_in_rule, "regra"),
        (use_in_goal, "meta"),
        (use_in_fixed_expense, "fixo(s)"),
        (use_in_rule_run, "reaplicação"),
    ],
)
def test_a_category_in_use_is_not_deleted(client, session, use, where):
    category_id = create(client).json()["id"]
    category = by_name(session, "Moradia")
    use(session, category)
    session.commit()

    response = client.delete(f"/categories/{category_id}")

    assert response.status_code == 409
    assert where in response.json()["detail"]
    assert "Moradia" in names(client)


def test_an_excluded_default_rule_does_not_hold_the_category(client, session):
    category_id = create(client).json()["id"]
    rule = session.scalars(select(Rule).where(Rule.seed_key == "Lazer")).one()
    client.patch(f"/rules/{rule.id}", json={"category_id": category_id})
    client.delete(f"/rules/{rule.id}")

    assert client.delete(f"/categories/{category_id}").status_code == 204


def test_a_deleted_category_id_is_refused_elsewhere(client, session):
    category_id = create(client).json()["id"]
    client.delete(f"/categories/{category_id}")
    transaction = add_transaction(session, by_name(session, "Outros"))
    account = Account(
        name="Cartão", type="credit_card", institution="nubank", closing_day=1, due_day=8
    )
    session.add(account)
    session.commit()
    goal = {"kind": "category", "period": "month", "category_id": category_id, "amount": "1.00"}
    csv = b'date,title,amount\n2026-12-01,Loja,"1,00"\n'

    path = f"/transactions/{transaction.id}/category"
    assert client.patch(path, json={"category_id": category_id}).status_code == 422
    assert client.post("/goals", json=goal).status_code == 422
    response = client.post(
        "/imports",
        data={"account_id": str(account.id), "category_overrides": json.dumps({"0": category_id})},
        files={"file": ("a.csv", csv, "text/csv")},
    )
    assert 400 <= response.status_code < 500


def test_the_database_refuses_a_duplicate_that_slipped_past_the_check(client, monkeypatch):
    """Dois pedidos ao mesmo tempo passam pela checagem: o índice único responde."""
    monkeypatch.setattr(service, "_check_name_is_free", lambda *_args, **_kwargs: None)

    assert create(client, "lazer").status_code == 409


def test_the_database_keeps_a_category_used_after_the_check(client, session, monkeypatch):
    category_id = create(client).json()["id"]
    transaction = add_transaction(session, by_name(session, "Moradia"))
    monkeypatch.setattr(service, "_uses", lambda *_args: [])

    assert client.delete(f"/categories/{category_id}").status_code == 409

    session.refresh(transaction)
    assert str(transaction.category_id) == category_id
    assert "Moradia" in names(client)


def test_the_list_ignores_case_and_accent_in_the_order(client):
    create(client, "água")

    assert names(client).index("água") < names(client).index("Alimentação")
