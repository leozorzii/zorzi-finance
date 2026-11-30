import csv
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from app.importers import nubank_statement
from app.importers.base import InvalidRowError, UnknownFormatError
from app.importers.detect import NUBANK_STATEMENT, detect_format, parse_file

FIXTURES = Path(__file__).parent / "fixtures"
SAMPLE = (FIXTURES / "nubank_statement_sample.csv").read_bytes()
SAMPLE_TEXT = SAMPLE.decode("utf-8")
HEADER = "Data,Valor,Identificador,Descrição\n"


def expected_rows() -> list[dict[str, str]]:
    with open(FIXTURES / "nubank_statement_expected.csv", encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


def one(line: str):
    return nubank_statement.parse(HEADER + line + "\n")[0]


def test_parses_every_row_exactly_as_the_gabarito() -> None:
    parsed = nubank_statement.parse(SAMPLE_TEXT)
    expected = expected_rows()

    assert len(parsed) == len(expected) == 78
    for row, want in zip(parsed, expected, strict=True):
        assert row.date == date.fromisoformat(want["date"])
        assert row.bank_type == want["bank_type"]
        assert row.description == want["description"]
        assert row.amount == Decimal(want["amount"])
        assert row.external_id == want["external_id"]


def test_totals_match_the_statement_summary() -> None:
    parsed = nubank_statement.parse(SAMPLE_TEXT)

    assert sum((r.amount for r in parsed if r.amount > 0), Decimal(0)) == Decimal("7802.80")
    assert sum((r.amount for r in parsed if r.amount < 0), Decimal(0)) == Decimal("-7459.34")


def test_sign_convention_and_type() -> None:
    debit = one("01/11/2026,-8.61,id-1,Compra no débito - CANTINA")
    credit = one("06/11/2026,59.44,id-2,Transferência recebida pelo Pix - FULANO")

    assert (debit.amount, debit.type) == (Decimal("-8.61"), "debit")
    assert (credit.amount, credit.type) == (Decimal("59.44"), "credit")


def test_description_is_the_original_and_never_altered() -> None:
    row = one(
        "15/11/2026,-26.71,id-1,"
        "Transferência enviada pelo Pix - THIAGO OLIVEIRA DUARTE      (Transferência enviada)"
    )

    assert row.description == "THIAGO OLIVEIRA DUARTE      (Transferência enviada)"
    assert row.original_title.endswith("DUARTE      (Transferência enviada)")


def test_description_stays_empty_when_the_bank_sends_none() -> None:
    row = one("09/11/2026,-794.63,id-1,Pagamento de fatura")

    assert row.description == ""
    assert row.bank_type == "Pagamento de fatura"
    assert row.original_title == "Pagamento de fatura"


def test_only_the_first_separator_splits_type_from_description() -> None:
    row = one(
        "02/11/2026,-1.00,id-1,Transferência enviada pelo Pix - PIX Marketplace - MERCADO PAGO"
    )

    assert row.bank_type == "Transferência enviada pelo Pix"
    assert row.description == "PIX Marketplace - MERCADO PAGO"


def test_bill_payment_is_flagged_and_rdb_movements_are_not() -> None:
    parsed = nubank_statement.parse(SAMPLE_TEXT)

    assert [r.is_bill_payment for r in parsed].count(True) == 1
    assert next(r for r in parsed if r.is_bill_payment).bank_type == "Pagamento de fatura"


def test_external_id_is_the_identifier_column() -> None:
    row = one("01/11/2026,-1.00,6ae7904c-e40c-4a6a-b953-fd0544f350da,Compra no débito - X")

    assert row.external_id == "6ae7904c-e40c-4a6a-b953-fd0544f350da"


def test_raw_data_keeps_the_original_columns() -> None:
    row = one("01/11/2026,-9.00,id-1,Compra no débito - X")

    assert row.raw_data == {
        "Data": "01/11/2026",
        "Valor": "-9.00",
        "Identificador": "id-1",
        "Descrição": "Compra no débito - X",
    }


def test_two_identical_purchases_on_the_same_day_are_kept() -> None:
    parsed = nubank_statement.parse(SAMPLE_TEXT)
    twins = [r for r in parsed if r.description == "P HENRIQUE SALGADOS"]

    assert len(twins) == 2
    assert twins[0].external_id != twins[1].external_id


def test_bom_and_blank_lines_are_tolerated() -> None:
    text = "﻿" + HEADER + "\n01/11/2026,-1.00,id-1,Compra no débito - X\n\n"

    assert len(nubank_statement.parse(text)) == 1


@pytest.mark.parametrize(
    ("line", "reason"),
    [
        ("2026-11-01,-1.00,id-1,Compra no débito - X", "data"),
        ("01/11/2026,abc,id-1,Compra no débito - X", "valor"),
        ("01/11/2026,0.00,id-1,Compra no débito - X", "valor"),
        ("01/11/2026,-1.00,,Compra no débito - X", "identificador"),
        ("01/11/2026,-1.00,id-1,", "descrição"),
        ("01/11/2026,-1.00,id-1", "colunas"),
    ],
)
def test_invalid_rows_report_the_line_number_without_leaking_data(line: str, reason: str) -> None:
    with pytest.raises(InvalidRowError) as error:
        nubank_statement.parse(HEADER + "01/11/2026,-1.00,ok,Compra no débito - X\n" + line + "\n")

    assert error.value.line_number == 3
    assert reason in error.value.reason
    assert "Compra" not in str(error.value)


def test_header_detection() -> None:
    assert nubank_statement.has_nubank_statement_header(SAMPLE_TEXT)
    assert nubank_statement.has_nubank_statement_header("data, valor,IDENTIFICADOR,descrição\n")
    assert not nubank_statement.has_nubank_statement_header("date,title,amount\n")
    with pytest.raises(UnknownFormatError):
        nubank_statement.parse('date,title,amount\n2025-01-01,X,"1,00"\n')


def test_detect_format_picks_the_statement_by_header_not_by_file_name() -> None:
    assert detect_format(SAMPLE) == NUBANK_STATEMENT
    fmt, rows = parse_file(SAMPLE)
    assert fmt == "nubank_statement"
    assert len(rows) == 78
