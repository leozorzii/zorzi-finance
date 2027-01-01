"""Validação dos valores na importação (#91): formato estrito, 2 casas e limite da coluna."""

import uuid
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.importers import nubank_card, nubank_statement
from app.importers.base import InvalidRowError
from app.models import ImportLog, Transaction
from app.seed import seed_defaults
from app.services.dedup import build_dedup_hashes

FIXTURES = Path(__file__).parent / "fixtures"


def card(amount: str) -> str:
    return f'date,title,amount\n2026-03-05,Loja X,"{amount}"\n'


def statement(amount: str) -> str:
    return f'Data,Valor,Identificador,Descrição\n05/03/2026,"{amount}",id-1,Compra - Loja X\n'


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("7,97", "-7.97"),
        ("- 821,85", "821.85"),
        ("-821,85", "821.85"),
        ("1.108,96", "-1108.96"),
        ("1108,96", "-1108.96"),
        ("10", "-10"),
        ("7,9", "-7.9"),
        ("9.999.999.999,99", "-9999999999.99"),
    ],
)
def test_card_accepts(raw: str, expected: str) -> None:
    (row,) = nubank_card.parse(card(raw))

    assert row.amount == Decimal(expected)
    assert row.raw_data["amount"] == raw


@pytest.mark.parametrize("raw", ["-9.00", "2000.00", "10", "7.9", "9999999999.99"])
def test_statement_accepts(raw: str) -> None:
    (row,) = nubank_statement.parse(statement(raw))

    assert row.amount == Decimal(raw)


# O motivo aparece na mensagem; o valor recebido, nunca.
@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        ("7.97", "formato"),
        ("7.975", "formato"),
        ("1.234", "formato"),
        ("1.23,45", "formato"),
        ("1,234.56", "formato"),
        ("+7,97", "formato"),
        ("1e30", "formato"),
        ("NaN", "formato"),
        ("\uff17,97", "formato"),  # dígito de largura total
        ("7,975", "2 casas"),
        ("7,970", "2 casas"),
        ("0,001", "2 casas"),
        ("10.000.000.000,00", "limite"),
        ("0,00", "zero"),
    ],
)
def test_card_rejects(raw: str, reason: str) -> None:
    with pytest.raises(InvalidRowError) as error:
        nubank_card.parse(card(raw))

    assert error.value.line_number == 2
    assert reason in error.value.reason
    assert raw not in str(error.value)


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        ("7,97", "formato"),
        ("1.234,56", "formato"),
        ("- 7.97", "formato"),
        ("+7.97", "formato"),
        ("1e30", "formato"),
        ("NaN", "formato"),
        ("\uff17.97", "formato"),
        ("7.975", "2 casas"),
        ("0.001", "2 casas"),
        ("10000000000.00", "limite"),
        ("-10000000000.00", "limite"),
        ("0.00", "zero"),
    ],
)
def test_statement_rejects(raw: str, reason: str) -> None:
    with pytest.raises(InvalidRowError) as error:
        nubank_statement.parse(statement(raw))

    assert error.value.line_number == 2
    assert reason in error.value.reason
    assert raw not in str(error.value)


@pytest.mark.parametrize(
    ("parser", "fixture", "value"),
    [
        (nubank_card, "nubank_card_bad_amount.csv", "7.97"),
        (nubank_statement, "nubank_statement_bad_amount.csv", "7.975"),
    ],
)
def test_one_bad_row_refuses_the_file_and_names_the_line(parser, fixture: str, value: str) -> None:
    with pytest.raises(InvalidRowError) as error:
        parser.parse((FIXTURES / fixture).read_text(encoding="utf-8"))

    assert error.value.line_number == 3
    assert value not in str(error.value)


def test_dedup_hash_of_a_valid_row_does_not_change() -> None:
    """Quem já importou não pode ganhar duplicatas ao reimportar."""
    rows = nubank_card.parse(card("1.108,96"))

    assert build_dedup_hashes(uuid.UUID(int=1), rows) == [
        "74a6858385e7f760c255781114343dcc534a24811b5f6f712c1ce37f5201dc01",
    ]


def new_account(client: TestClient, kind: str) -> str:
    data = {"name": "Conta X", "institution": "nubank", "type": kind}
    if kind == "credit_card":
        data |= {"closing_day": 3, "due_day": 10}
    return client.post("/accounts", json=data).json()["id"]


@pytest.mark.parametrize(
    ("kind", "fixture"),
    [
        ("credit_card", "nubank_card_bad_amount.csv"),
        ("checking", "nubank_statement_bad_amount.csv"),
    ],
)
@pytest.mark.parametrize("path", ["/imports/preview", "/imports"])
def test_api_refuses_the_file_and_saves_nothing(
    client: TestClient, session: Session, path: str, kind: str, fixture: str
) -> None:
    seed_defaults(session)
    account_id = new_account(client, kind)

    response = client.post(
        path,
        data={"account_id": account_id},
        files={"file": ("a.csv", (FIXTURES / fixture).read_bytes())},
    )

    assert response.status_code == 422
    assert "Linha 3" in response.json()["detail"]
    assert session.scalar(select(func.count()).select_from(Transaction)) == 0
    assert session.scalar(select(func.count()).select_from(ImportLog)) == 0


def test_the_largest_accepted_amount_is_saved_and_the_dashboard_still_opens(
    client: TestClient, session: Session
) -> None:
    seed_defaults(session)
    account_id = new_account(client, "credit_card")

    response = client.post(
        "/imports",
        data={"account_id": account_id},
        files={"file": ("a.csv", card("9.999.999.999,99").encode())},
    )
    assert response.status_code in (200, 201), response.text

    dashboard = client.get("/dashboard", params={"month": "2026-03"})
    assert dashboard.status_code == 200
    assert "9999999999.99" in dashboard.text
