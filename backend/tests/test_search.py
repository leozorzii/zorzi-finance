"""N1f: busca de lançamentos sem acento, sem caixa e com curingas tratados como texto."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Account, Transaction


@pytest.fixture(autouse=True)
def transactions(session: Session) -> None:
    account = Account(name="Conta", type="checking", institution="nubank")
    session.add(account)
    session.flush()
    rows = [
        ("Farmácia São João", "Compra no débito", None),
        ("LOJA 100% ALGODAO", "Compra no débito", None),
        ("PEDIDO_42 EXEMPLO", "Compra no débito", None),
        ("PADARIA", "Transferência enviada pelo Pix", "Café da manhã"),
        (r"BARRA \ INVERTIDA", None, None),
    ]
    for description, bank_type, note in rows:
        session.add(
            Transaction(
                account_id=account.id,
                description=description,
                bank_type=bank_type,
                note=note,
                amount=Decimal("-1.00"),
                date=date(2026, 11, 2),
                effective_date=date(2026, 11, 2),
                type="debit",
                source="csv",
                dedup_hash=uuid.uuid4().hex,
            )
        )
    session.commit()


def search(client: TestClient, q: str) -> list[str]:
    body = client.get("/transactions", params={"q": q}).json()
    assert body["total"] == len(body["items"])
    return sorted(item["description"] for item in body["items"])


@pytest.mark.parametrize("q", ["farmacia", "FARMÁCIA", "Farmácia", "sao joao", "SÃO  JOÃO"])
def test_search_ignores_accents_and_case(client: TestClient, q: str) -> None:
    assert search(client, q) == ["Farmácia São João"]


@pytest.mark.parametrize(
    ("q", "expected"),
    [
        ("%", ["LOJA 100% ALGODAO"]),
        ("_", ["PEDIDO_42 EXEMPLO"]),
        ("100%", ["LOJA 100% ALGODAO"]),
        ("\\", [r"BARRA \ INVERTIDA"]),
        ("%farmacia%", []),
    ],
)
def test_wildcards_are_plain_text(client: TestClient, q: str, expected: list[str]) -> None:
    assert search(client, q) == expected


def test_search_covers_bank_type_and_note(client: TestClient) -> None:
    assert search(client, "transferencia") == ["PADARIA"]
    assert search(client, "cafe da manha") == ["PADARIA"]


def test_search_does_not_match_across_two_fields(client: TestClient) -> None:
    assert search(client, "padaria transferencia") == []


def test_editing_the_note_updates_the_search(client: TestClient) -> None:
    padaria = client.get("/transactions", params={"q": "cafe"}).json()["items"][0]

    client.patch(f"/transactions/{padaria['id']}/note", json={"note": "Lanche rápido"})

    assert search(client, "cafe") == []
    assert search(client, "RAPIDO") == ["PADARIA"]
