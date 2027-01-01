"""Arquivos malformados (#92): erro 422 em pt-BR com a linha, nunca 500 nem 409 enganoso."""

from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.importers import nubank_card, nubank_statement
from app.importers.base import ImportFileError, InvalidRowError
from app.importers.detect import parse_file
from app.models import ImportLog, Transaction
from app.seed import seed_defaults

FIXTURES = Path(__file__).parent / "fixtures"
CARD = "date,title,amount\n"
STATEMENT = "Data,Valor,Identificador,Descrição\n"
GIANT = "A" * 200_000  # acima do limite de campo do módulo `csv` (128 KB)

CARD_OK = '2026-03-05,Loja X,"1,00"\n'
STATEMENT_OK = "05/03/2026,-1.00,id-1,Compra - Loja X\n"


def statement_row(raw_date: str = "06/03/2026", external_id: str = "id-2", title: str = "Loja Y"):
    return f"{raw_date},-2.00,{external_id},{title}\n"


# (conteúdo do arquivo, tipo de conta, linha esperada, trecho do motivo)
BAD_FILES = {
    "giant-field-card": (
        CARD + CARD_OK + f'2026-03-06,{GIANT},"1,00"\n',
        "credit_card",
        3,
        "grande",
    ),
    "giant-field-statement": (
        STATEMENT + STATEMENT_OK + statement_row(title=GIANT),
        "checking",
        3,
        "grande",
    ),
    "giant-header": (f"date,title,{GIANT}\n", "credit_card", 1, "grande"),
    "nul-card": (CARD + CARD_OK + '2026-03-06,Lo\x00ja,"1,00"\n', "credit_card", 3, "nulo"),
    "nul-statement": (
        STATEMENT + STATEMENT_OK + statement_row(title="Lo\x00ja"),
        "checking",
        3,
        "nulo",
    ),
    "nul-header": ("date,title,amount\x00\n" + CARD_OK, "credit_card", 1, "nulo"),
    "last-day-card": (CARD + CARD_OK + '9999-12-31,Loja X,"1,00"\n', "credit_card", 3, "data"),
    "far-future-statement": (
        STATEMENT + STATEMENT_OK + statement_row(raw_date="31/12/9999"),
        "checking",
        3,
        "data",
    ),
    "far-past-card": (CARD + CARD_OK + '0001-01-01,Loja X,"1,00"\n', "credit_card", 3, "data"),
    "repeated-id": (
        (FIXTURES / "nubank_statement_repeated_id.csv").read_text(encoding="utf-8"),
        "checking",
        4,
        "linha 2",
    ),
}


@pytest.mark.parametrize("name", BAD_FILES)
def test_parser_names_the_line_without_leaking_data(name: str) -> None:
    content, _kind, line, reason = BAD_FILES[name]

    with pytest.raises(InvalidRowError) as error:
        parse_file(content.encode("utf-8"))

    assert error.value.line_number == line
    assert reason in error.value.reason
    assert "Loja" not in str(error.value)
    assert "id-inventado" not in str(error.value)


def test_a_file_of_byte_order_marks_is_just_unknown() -> None:
    with pytest.raises(ImportFileError):
        parse_file("\ufeff\ufeff".encode())


@pytest.mark.parametrize("year", [1900, 2100])
def test_dates_at_the_edges_of_the_range_are_accepted(year: int) -> None:
    (card,) = nubank_card.parse(CARD + f'{year}-12-31,Loja X,"1,00"\n')
    (statement,) = nubank_statement.parse(STATEMENT + statement_row(raw_date=f"31/12/{year}"))

    assert card.date == statement.date == date(year, 12, 31)


def new_account(client: TestClient, kind: str) -> str:
    data = {"name": "Conta X", "institution": "nubank", "type": kind}
    if kind == "credit_card":
        data |= {"closing_day": 3, "due_day": 10}
    return client.post("/accounts", json=data).json()["id"]


@pytest.mark.parametrize("name", BAD_FILES)
@pytest.mark.parametrize("path", ["/imports/preview", "/imports"])
def test_api_answers_422_and_saves_nothing(
    client: TestClient, session: Session, path: str, name: str
) -> None:
    content, kind, line, _reason = BAD_FILES[name]
    seed_defaults(session)
    account_id = new_account(client, kind)

    response = client.post(
        path,
        data={"account_id": account_id},
        files={"file": ("a.csv", content.encode("utf-8"))},
    )

    assert response.status_code == 422, response.text
    assert f"Linha {line} " in response.json()["detail"]
    assert session.scalar(select(func.count()).select_from(Transaction)) == 0
    assert session.scalar(select(func.count()).select_from(ImportLog)) == 0
