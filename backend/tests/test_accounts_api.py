"""Criar, editar e excluir contas, sem perder nem desatualizar lançamentos em silêncio."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Transaction
from app.seed import seed_defaults

CARD_CSV = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()
CARD = {
    "name": "Cartão",
    "type": "credit_card",
    "institution": "nubank",
    "closing_day": 3,
    "due_day": 10,
}


@pytest.fixture
def card(client: TestClient, session: Session) -> dict:
    seed_defaults(session)
    return client.post("/accounts", json=CARD).json()


def import_card(client: TestClient, account_id: str) -> str:
    response = client.post(
        "/imports",
        data={"account_id": account_id},
        files={"file": ("fatura.csv", CARD_CSV, "text/csv")},
    )
    return response.json()["import_id"]


def due_dates(session: Session) -> set[str]:
    session.expire_all()
    return {d.isoformat() for d in session.scalars(select(Transaction.effective_date))}


def test_list_shows_how_many_transactions_each_account_has(client: TestClient, card: dict) -> None:
    assert client.get("/accounts").json()[0]["transaction_count"] == 0

    import_card(client, card["id"])

    assert client.get("/accounts").json()[0]["transaction_count"] == 11


def test_rename_does_not_touch_the_transactions(
    client: TestClient, session: Session, card: dict
) -> None:
    import_card(client, card["id"])

    response = client.patch(f"/accounts/{card['id']}", json={"name": "  Roxinho "})

    assert response.status_code == 200
    assert response.json()["name"] == "Roxinho"
    assert response.json()["closing_day"] == 3
    assert response.json()["recalculated"] == 0


def test_changing_the_billing_days_recalculates_the_cash_date(
    client: TestClient, session: Session, card: dict
) -> None:
    """Compras de 10 a 26/01/2025. Fecha dia 3 -> vencem em 10/02. Fechando dia 20 e vencendo dia
    27, as de 10 a 18/01 vencem em 27/01 e as do dia 20 em diante, em 27/02."""
    import_card(client, card["id"])
    assert due_dates(session) == {"2025-02-10"}

    response = client.patch(f"/accounts/{card['id']}", json={"closing_day": 20, "due_day": 27})

    assert response.json()["recalculated"] == 11
    assert due_dates(session) == {"2025-01-27", "2025-02-27"}


def test_new_billing_days_can_be_valid_only_from_now_on(
    client: TestClient, session: Session, card: dict
) -> None:
    import_card(client, card["id"])

    response = client.patch(
        f"/accounts/{card['id']}",
        json={"due_day": 27, "recalculate_effective_dates": False},
    )

    assert (response.json()["due_day"], response.json()["recalculated"]) == (27, 0)
    assert due_dates(session) == {"2025-02-10"}


def test_type_can_only_change_while_the_account_is_empty(client: TestClient, card: dict) -> None:
    empty = client.patch(f"/accounts/{card['id']}", json={"type": "checking"})
    assert empty.status_code == 200
    # Conta corrente não tem fatura: os dias são apagados.
    assert (empty.json()["closing_day"], empty.json()["due_day"]) == (None, None)

    back = client.patch(f"/accounts/{card['id']}", json={"type": "credit_card"})
    assert back.status_code == 422  # cartão precisa dos dias
    client.patch(f"/accounts/{card['id']}", json=CARD)
    import_card(client, card["id"])

    blocked = client.patch(f"/accounts/{card['id']}", json={"type": "checking"})
    assert blocked.status_code == 409
    assert "11 lançamento" in blocked.json()["detail"]


@pytest.mark.parametrize(
    "change",
    [{"name": "   "}, {"closing_day": 0}, {"due_day": 32}, {"due_day": None}, {"type": "poupança"}],
)
def test_invalid_changes_are_rejected(client: TestClient, card: dict, change: dict) -> None:
    assert client.patch(f"/accounts/{card['id']}", json=change).status_code == 422
    assert client.get("/accounts").json()[0]["name"] == "Cartão"


def test_empty_account_can_be_deleted(client: TestClient, card: dict) -> None:
    assert client.delete(f"/accounts/{card['id']}").status_code == 204
    assert client.get("/accounts").json() == []
    assert client.delete(f"/accounts/{card['id']}").status_code == 404
    assert client.patch(f"/accounts/{card['id']}", json={"name": "x"}).status_code == 404


def test_account_with_transactions_is_not_deleted(
    client: TestClient, session: Session, card: dict
) -> None:
    import_id = import_card(client, card["id"])

    blocked = client.delete(f"/accounts/{card['id']}")

    assert blocked.status_code == 409
    assert "Desfaça" in blocked.json()["detail"]
    assert client.get("/transactions").json()["total"] == 11

    client.delete(f"/imports/{import_id}")
    assert client.delete(f"/accounts/{card['id']}").status_code == 204
