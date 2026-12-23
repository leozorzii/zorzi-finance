"""Reaplicar as regras ao histórico: prévia, proteção das escolhas do usuário e desfazer."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Transaction
from app.seed import seed_defaults

CARD_CSV = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()


@pytest.fixture
def categories(client: TestClient, session: Session) -> dict[str, str]:
    """Fatura da fixture já importada com as regras padrão. Devolve {categoria: id}."""
    seed_defaults(session)
    account = client.post(
        "/accounts",
        json={
            "name": "Cartão",
            "type": "credit_card",
            "institution": "nubank",
            "closing_day": 3,
            "due_day": 10,
        },
    ).json()
    client.post(
        "/imports",
        data={"account_id": account["id"]},
        files={"file": ("fatura.csv", CARD_CSV, "text/csv")},
    )
    return {c["name"]: c["id"] for c in client.get("/categories").json()}


@pytest.fixture
def uber_is_fun(client: TestClient, categories: dict[str, str]) -> None:
    """Regra nova que passa a mandar as 4 corridas de Uber para Lazer."""
    client.post(
        "/rules",
        json={
            "name": "Uber é lazer",
            "conditions": [{"field": "description", "op": "contains", "value": "uber"}],
            "category_id": categories["Lazer"],
        },
    )


def preview(client: TestClient) -> dict:
    response = client.get("/rule-runs/preview")
    assert response.status_code == 200, response.text
    return response.json()


def choice(change: dict) -> dict:
    return {k: change[k] for k in ("transaction_id", "from_category_id", "to_category_id")}


def apply(client: TestClient, changes: list[dict]):
    return client.post("/rule-runs", json={"changes": [choice(c) for c in changes]})


def snapshot(session: Session) -> dict:
    session.expire_all()
    return {
        t.id: (str(t.category_id), t.exclude_from_reports, t.category_chosen_by_user)
        for t in session.scalars(select(Transaction))
    }


def test_nothing_to_change_right_after_importing(
    client: TestClient, categories: dict[str, str]
) -> None:
    assert preview(client) == {"changes": [], "protected": 0, "warnings": []}


def test_preview_lists_the_changes_without_saving(
    client: TestClient, session: Session, categories: dict[str, str], uber_is_fun: None
) -> None:
    before = snapshot(session)

    body = preview(client)

    assert len(body["changes"]) == 4
    first = body["changes"][0]
    assert first["description"] == "Uber Uber *Trip Help.U"
    assert first["from_category_id"] == categories["Transporte por app"]
    assert first["to_category_id"] == categories["Lazer"]
    assert first["rule_name"] == "Uber é lazer"
    assert first["origin_known"] is True
    assert snapshot(session) == before


def test_apply_only_what_was_selected_then_undo_everything(
    client: TestClient, session: Session, categories: dict[str, str], uber_is_fun: None
) -> None:
    before = snapshot(session)
    changes = preview(client)["changes"]

    response = apply(client, changes[:3])

    assert response.status_code == 201
    assert response.json()["changed"] == 3
    after = snapshot(session)
    assert sum(category == categories["Lazer"] for category, *_ in after.values()) == 3
    assert len(preview(client)["changes"]) == 1
    [run] = client.get("/rule-runs").json()
    assert run["changed"] == 3

    undone = client.delete(f"/rule-runs/{run['id']}")

    assert undone.json() == {"restored": 3, "skipped": 0}
    assert snapshot(session) == before
    assert client.get("/rule-runs").json() == []
    assert client.delete(f"/rule-runs/{run['id']}").status_code == 404


def test_choices_made_by_the_user_are_never_proposed(
    client: TestClient, categories: dict[str, str]
) -> None:
    uber = client.get("/transactions", params={"q": "uber"}).json()["items"][0]
    client.patch(
        f"/transactions/{uber['id']}/category", json={"category_id": categories["Educação"]}
    )

    body = preview(client)

    assert body["changes"] == []
    assert body["protected"] == 1
    forced = {
        "transaction_id": uber["id"],
        "from_category_id": categories["Educação"],
        "to_category_id": categories["Transporte por app"],
    }
    assert client.post("/rule-runs", json={"changes": [forced]}).status_code == 409


def test_old_transactions_are_proposed_with_a_warning_flag(
    client: TestClient, session: Session, categories: dict[str, str], uber_is_fun: None
) -> None:
    """Antes desta versão não se gravava quem escolheu a categoria."""
    session.execute(update(Transaction).values(category_chosen_by_user=None))
    session.commit()

    assert [c["origin_known"] for c in preview(client)["changes"]] == [False] * 4


def test_reports_follow_the_new_category(
    client: TestClient, session: Session, categories: dict[str, str]
) -> None:
    client.post(
        "/rules",
        json={
            "name": "Loja é repasse",
            "conditions": [{"field": "description", "op": "contains", "value": "loja exemplo"}],
            "category_id": categories["Repasse"],
        },
    )

    run = apply(client, preview(client)["changes"]).json()

    loja = client.get("/transactions", params={"q": "loja exemplo"}).json()["items"][0]
    assert loja["exclude_from_reports"] is True
    client.delete(f"/rule-runs/{run['id']}")
    loja = client.get("/transactions", params={"q": "loja exemplo"}).json()["items"][0]
    assert loja["exclude_from_reports"] is False


def test_stale_preview_is_rejected_and_nothing_changes(
    client: TestClient, session: Session, categories: dict[str, str], uber_is_fun: None
) -> None:
    changes = preview(client)["changes"]
    client.patch(
        f"/transactions/{changes[0]['transaction_id']}/category",
        json={"category_id": categories["Saúde"]},
    )
    before = snapshot(session)

    response = apply(client, changes)

    assert response.status_code == 409
    assert "prévia" in response.json()["detail"]
    assert snapshot(session) == before
    assert client.get("/rule-runs").json() == []


def test_undo_keeps_what_the_user_changed_afterwards(
    client: TestClient, categories: dict[str, str], uber_is_fun: None
) -> None:
    changes = preview(client)["changes"]
    run = apply(client, changes).json()
    edited = changes[0]["transaction_id"]
    client.patch(f"/transactions/{edited}/category", json={"category_id": categories["Saúde"]})

    assert client.delete(f"/rule-runs/{run['id']}").json() == {"restored": 3, "skipped": 1}

    items = client.get("/transactions", params={"q": "uber"}).json()["items"]
    assert {i["id"]: i["category_id"] for i in items}[edited] == categories["Saúde"]


def test_undoing_the_import_cleans_the_run(
    client: TestClient, categories: dict[str, str], uber_is_fun: None
) -> None:
    apply(client, preview(client)["changes"])
    [log] = client.get("/imports").json()

    assert client.delete(f"/imports/{log['id']}").json() == {"removed": 11}

    assert client.get("/rule-runs").json() == []


def test_bill_payment_is_never_recategorized_by_a_rule(
    client: TestClient, categories: dict[str, str]
) -> None:
    client.post(
        "/rules",
        json={
            "name": "Pega tudo",
            "conditions": [{"field": "description", "op": "regex", "value": "."}],
            "category_id": categories["Lazer"],
        },
    )

    descriptions = {c["description"] for c in preview(client)["changes"]}

    assert "Pg *Loja Exemplo" in descriptions
    assert "Pagamento recebido" not in descriptions


def test_empty_selection_is_rejected(client: TestClient, categories: dict[str, str]) -> None:
    assert client.post("/rule-runs", json={"changes": []}).status_code == 422
