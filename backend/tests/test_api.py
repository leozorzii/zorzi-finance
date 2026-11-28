import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.seed import seed_defaults

FIXTURE = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()


@pytest.fixture
def card_id(client: TestClient, session: Session) -> str:
    seed_defaults(session)
    response = client.post(
        "/accounts",
        json={
            "name": "Nubank Cartão",
            "type": "credit_card",
            "institution": "nubank",
            "closing_day": 3,
            "due_day": 10,
        },
    )
    assert response.status_code == 201
    return response.json()["id"]


def upload(client: TestClient, path: str, account_id: str, content: bytes = FIXTURE, **extra):
    return client.post(
        path,
        data={"account_id": account_id, **extra},
        files={"file": ("fatura.csv", content, "text/csv")},
    )


def test_create_and_list_accounts(client: TestClient, card_id: str) -> None:
    accounts = client.get("/accounts").json()

    assert [a["id"] for a in accounts] == [card_id]


def test_credit_card_without_days_is_rejected(client: TestClient) -> None:
    response = client.post(
        "/accounts", json={"name": "Cartão", "type": "credit_card", "institution": "nubank"}
    )

    assert response.status_code == 422


def test_categories_are_seeded(client: TestClient, card_id: str) -> None:
    names = {c["name"] for c in client.get("/categories").json()}

    assert {"Transporte por app", "Barbearia", "Assinaturas", "Outros"} <= names


def test_preview_returns_rows_without_saving(client: TestClient, card_id: str) -> None:
    response = upload(client, "/imports/preview", card_id)

    body = response.json()
    assert response.status_code == 200
    assert body["format"] == "nubank_card"
    assert (body["new_count"], body["duplicate_count"]) == (11, 0)
    assert body["rows"][0]["amount"] == "-6.43"  # dinheiro como string decimal
    assert body["rows"][0]["effective_date"] == "2025-02-10"
    assert client.get("/transactions").json()["total"] == 0


def test_confirm_then_list_transactions(client: TestClient, card_id: str) -> None:
    response = upload(client, "/imports", card_id)

    assert response.status_code == 201
    assert response.json()["imported"] == 11
    listing = client.get("/transactions", params={"account_id": card_id, "limit": 5}).json()
    assert listing["total"] == 11
    assert len(listing["items"]) == 5
    assert listing["items"][0]["date"] == "2025-01-26"  # mais recente primeiro


def test_confirm_twice_does_not_duplicate(client: TestClient, card_id: str) -> None:
    upload(client, "/imports", card_id)

    again = upload(client, "/imports", card_id).json()

    assert (again["imported"], again["skipped_duplicates"], again["import_id"]) == (0, 11, None)
    assert client.get("/transactions").json()["total"] == 11


def test_confirm_with_category_override(client: TestClient, card_id: str) -> None:
    categories = {c["name"]: c["id"] for c in client.get("/categories").json()}
    overrides = json.dumps({"7": categories["Assinaturas"]})

    upload(client, "/imports", card_id, category_overrides=overrides)

    items = client.get("/transactions").json()["items"]
    store = next(t for t in items if t["description"] == "Pg *Loja Exemplo")
    assert store["category_id"] == categories["Assinaturas"]


def test_invalid_overrides_json_is_422(client: TestClient, card_id: str) -> None:
    response = upload(client, "/imports", card_id, category_overrides="não é json")

    assert response.status_code == 422


def test_unknown_format_is_422_with_clear_message(client: TestClient, card_id: str) -> None:
    response = upload(client, "/imports/preview", card_id, content=b"foo,bar\n1,2\n")

    assert response.status_code == 422
    assert "não reconhecido" in response.json()["detail"]


def test_unknown_account_is_404(client: TestClient, card_id: str) -> None:
    response = upload(client, "/imports/preview", "00000000-0000-0000-0000-000000000000")

    assert response.status_code == 404


def test_undo_import_via_api(client: TestClient, card_id: str) -> None:
    import_id = upload(client, "/imports", card_id).json()["import_id"]
    assert len(client.get("/imports").json()) == 1

    response = client.delete(f"/imports/{import_id}")

    assert response.json() == {"removed": 11}
    assert client.get("/transactions").json()["total"] == 0
    assert client.delete(f"/imports/{import_id}").status_code == 404


def test_patch_transaction_category(client: TestClient, card_id: str) -> None:
    upload(client, "/imports", card_id)
    categories = {c["name"]: c["id"] for c in client.get("/categories").json()}
    transaction = client.get("/transactions").json()["items"][0]

    response = client.patch(
        f"/transactions/{transaction['id']}/category",
        json={"category_id": categories["Barbearia"]},
    )

    assert response.json()["category_id"] == categories["Barbearia"]


def test_patch_with_unknown_category_is_422(client: TestClient, card_id: str) -> None:
    upload(client, "/imports", card_id)
    transaction = client.get("/transactions").json()["items"][0]

    response = client.patch(
        f"/transactions/{transaction['id']}/category",
        json={"category_id": "00000000-0000-0000-0000-000000000000"},
    )

    assert response.status_code == 422


def test_cors_allows_only_configured_origin(client: TestClient) -> None:
    allowed = client.get("/health", headers={"Origin": "http://localhost:5173"})
    blocked = client.get("/health", headers={"Origin": "http://evil.example"})

    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in blocked.headers
