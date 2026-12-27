"""CRUD de regras, ordem, "testar regra" e a convivência com o seed."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.seed import seed_defaults

CARD_CSV = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()


@pytest.fixture
def categories(client: TestClient, session: Session) -> dict[str, str]:
    seed_defaults(session)
    return {c["name"]: c["id"] for c in client.get("/categories").json()}


@pytest.fixture
def card_id(client: TestClient, categories: dict[str, str]) -> str:
    account = {
        "name": "Cartão",
        "type": "credit_card",
        "institution": "nubank",
        "closing_day": 3,
        "due_day": 10,
    }
    return client.post("/accounts", json=account).json()["id"]


def contains(value: str, field: str = "description") -> list[dict]:
    return [{"field": field, "op": "contains", "value": value}]


def upload(client: TestClient, path: str, card_id: str) -> dict:
    response = client.post(
        path, data={"account_id": card_id}, files={"file": ("f.csv", CARD_CSV, "text/csv")}
    )
    assert response.status_code in (200, 201), response.text
    return response.json()


def names(client: TestClient) -> list[str]:
    return [rule["name"] for rule in client.get("/rules").json()]


def by_name(client: TestClient, name: str) -> dict:
    return next(rule for rule in client.get("/rules").json() if rule["name"] == name)


def test_default_rules_are_listed_in_evaluation_order(
    client: TestClient, categories: dict[str, str]
) -> None:
    rules = client.get("/rules").json()

    assert [r["name"] for r in rules][:2] == [
        "Investimentos (aplicação e resgate)",
        "Boleto ao Banco Inter (fatura do cartão)",
    ]
    assert all(r["origin"] == "default" and r["problem"] is None for r in rules)


def test_new_rule_goes_first_and_changes_the_next_preview(
    client: TestClient, categories: dict[str, str], card_id: str
) -> None:
    """Uma regra criada a partir de uma correção precisa vencer a regra que errou."""
    response = client.post(
        "/rules",
        json={
            "name": "Uber a trabalho",
            "conditions": contains("uber uber"),
            "category_id": categories["Lazer"],
        },
    )

    assert response.status_code == 201
    assert response.json()["origin"] == "user"
    assert names(client)[0] == "Uber a trabalho"
    preview = upload(client, "/imports/preview", card_id)
    assert preview["rows"][0]["category_id"] == categories["Lazer"]


@pytest.mark.parametrize(
    ("conditions", "message"),
    [
        ([], "pelo menos uma condição"),
        ([{"field": "description", "op": "regex", "value": "(uber"}], "expressão regular inválida"),
        ([{"field": "description", "op": "contains", "value": "  "}], "sem valor"),
        ([{"field": "amount", "op": "lt", "value": "dez"}], "número inválido"),
        ([{"field": "amount", "op": "contains", "value": "10"}], "operador inválido"),
        ([{"field": "description", "op": "contains", "value": "x" * 301}], "300 caracteres"),
    ],
)
def test_bad_rule_is_rejected_when_saving(
    client: TestClient, categories: dict[str, str], conditions: list[dict], message: str
) -> None:
    payload = {"name": "Ruim", "conditions": conditions, "category_id": categories["Lazer"]}

    for response in (
        client.post("/rules", json=payload),
        client.patch(f"/rules/{by_name(client, 'Delivery')['id']}", json=payload),
        client.post("/rules/test", json=payload),
    ):
        assert response.status_code == 422
        assert message in response.json()["detail"]
    assert "Ruim" not in names(client)


def test_rule_needs_a_name_and_an_existing_category(
    client: TestClient, categories: dict[str, str]
) -> None:
    good = {"name": "Boa", "conditions": contains("x"), "category_id": categories["Lazer"]}

    assert client.post("/rules", json={**good, "name": "  "}).status_code == 422
    missing = {**good, "category_id": "00000000-0000-0000-0000-000000000000"}
    assert client.post("/rules", json=missing).status_code == 422


def test_edited_default_rule_survives_the_next_startup(
    client: TestClient, session: Session, categories: dict[str, str]
) -> None:
    rule = by_name(client, "Delivery")

    response = client.patch(
        f"/rules/{rule['id']}", json={"name": "Comida em casa", "conditions": contains("LANCHE")}
    )

    assert response.json()["origin"] == "edited"
    seed_defaults(session)
    assert by_name(client, "Comida em casa")["conditions"] == contains("LANCHE")
    assert "Delivery" not in names(client)  # renomear não faz o seed criar outra


def test_switching_a_rule_off_survives_the_next_startup(
    client: TestClient, session: Session, categories: dict[str, str]
) -> None:
    seed_defaults(session, known_people=["FULANO DE TAL"])
    for name in ("Delivery", "Pessoas conhecidas (a confirmar)"):
        client.patch(f"/rules/{by_name(client, name)['id']}", json={"is_active": False})

    seed_defaults(session, known_people=["FULANO DE TAL"])

    assert by_name(client, "Delivery")["is_active"] is False
    assert by_name(client, "Pessoas conhecidas (a confirmar)")["is_active"] is False


def test_deleted_rules_do_not_come_back(
    client: TestClient, session: Session, categories: dict[str, str], card_id: str
) -> None:
    rule = by_name(client, "Apps de transporte")

    assert client.delete(f"/rules/{rule['id']}").status_code == 204

    seed_defaults(session)
    assert "Apps de transporte" not in names(client)
    assert client.delete(f"/rules/{rule['id']}").status_code == 404
    preview = upload(client, "/imports/preview", card_id)
    assert preview["rows"][0]["category_id"] == categories["Outros"]


def test_user_rule_named_like_a_default_one_is_left_alone(
    client: TestClient, session: Session, categories: dict[str, str]
) -> None:
    client.post(
        "/rules",
        json={
            "name": "Delivery",
            "conditions": contains("MARMITA"),
            "category_id": categories["Alimentação"],
        },
    )

    seed_defaults(session)

    assert names(client).count("Delivery") == 2
    mine = next(r for r in client.get("/rules").json() if r["origin"] == "user")
    assert mine["conditions"] == contains("MARMITA")


def test_reorder_is_kept_and_default_rules_still_get_updates(
    client: TestClient, session: Session, categories: dict[str, str]
) -> None:
    rules = client.get("/rules").json()
    ids = [r["id"] for r in rules]
    new_order = [ids[-1], *ids[:-1]]

    response = client.put("/rules/order", json={"ids": new_order})

    assert [r["id"] for r in response.json()] == new_order
    seed_defaults(session)
    after = client.get("/rules").json()
    assert [r["id"] for r in after] == new_order
    # Mudar a ordem não conta como editar: a regra continua recebendo melhorias do seed.
    assert all(r["origin"] == "default" for r in after)


def test_reorder_needs_the_complete_list(client: TestClient, categories: dict[str, str]) -> None:
    ids = [r["id"] for r in client.get("/rules").json()]

    assert client.put("/rules/order", json={"ids": ids[1:]}).status_code == 409
    assert client.put("/rules/order", json={"ids": [ids[0], *ids[:-1]]}).status_code == 409


def test_testing_a_rule_counts_what_it_reaches_without_saving(
    client: TestClient, categories: dict[str, str], card_id: str
) -> None:
    upload(client, "/imports", card_id)
    before = names(client)

    result = client.post(
        "/rules/test",
        json={"conditions": contains("uber"), "category_id": categories["Transporte por app"]},
    ).json()

    # Na fixture há 4 corridas de Uber, e as 4 já estão em Transporte por app.
    assert (result["matched"], result["already_in_category"]) == (4, 4)
    assert len(result["samples"]) == 4
    assert result["samples"][0]["description"] == "Uber Uber *Trip Help.U"
    assert names(client) == before


def test_testing_combines_all_the_conditions(
    client: TestClient, categories: dict[str, str], card_id: str
) -> None:
    upload(client, "/imports", card_id)
    conditions = [*contains("uber"), {"field": "amount", "op": "lt", "value": "-10"}]

    result = client.post("/rules/test", json={"conditions": conditions}).json()

    assert (result["matched"], result["already_in_category"]) == (2, None)  # os dois de 11,05


def test_accents_in_a_regex_do_not_matter(client: TestClient, categories: dict[str, str]) -> None:
    response = client.post(
        "/rules",
        json={
            "name": "Farmácia",
            "conditions": [{"field": "description", "op": "regex", "value": r"^farmácia\b"}],
            "category_id": categories["Saúde"],
        },
    )

    assert response.status_code == 201
    from app.services.rule_engine import RuleInput, matches_all

    assert matches_all(RuleInput("FARMACIA CENTRAL", 0), response.json()["conditions"])
