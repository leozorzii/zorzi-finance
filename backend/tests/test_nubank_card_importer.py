from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from app.importers.base import InvalidRowError, UnknownFormatError
from app.importers.nubank_card import parse

FIXTURE = Path(__file__).parent / "fixtures" / "nubank_card_sample.csv"
HEADER = "date,title,amount\n"


def one(line: str):
    (row,) = parse(HEADER + line + "\n")
    return row


def test_parses_every_row_of_the_fixture() -> None:
    rows = parse(FIXTURE.read_text(encoding="utf-8"))

    assert len(rows) == 11
    assert rows[0].date == date(2025, 1, 26)
    assert rows[0].description == "Uber Uber *Trip Help.U"


def test_purchase_becomes_negative_debit() -> None:
    row = one('2025-01-26,Loja X,"7,97"')

    assert row.amount == Decimal("-7.97")
    assert row.type == "debit"


def test_payment_with_space_after_sign_becomes_positive_credit() -> None:
    row = one('2025-01-15,Pagamento recebido,"- 821,85"')

    assert row.amount == Decimal("821.85")
    assert row.type == "credit"


def test_amount_is_decimal_not_float() -> None:
    row = one('2025-01-26,Loja X,"0,10"')

    assert isinstance(row.amount, Decimal)
    assert row.amount == Decimal("-0.10")


def test_thousands_separator_is_supported() -> None:
    row = one('2025-01-26,Loja X,"1.108,96"')

    assert row.amount == Decimal("-1108.96")


def test_bill_payment_is_flagged_as_not_an_expense() -> None:
    payment = one('2025-01-15,Pagamento recebido,"- 500,00"')
    purchase = one('2025-01-15,Loja X,"5,00"')

    assert payment.is_bill_payment is True
    assert purchase.is_bill_payment is False


def test_installment_title_is_split_into_description_and_numbers() -> None:
    row = one('2025-01-10,Papelaria Alfa - Parcela 3/4,"75,50"')

    assert row.description == "Papelaria Alfa"
    assert row.installment_number == 3
    assert row.total_installments == 4
    assert row.amount == Decimal("-75.50")
    assert row.original_title == "Papelaria Alfa - Parcela 3/4"


def test_non_installment_has_no_installment_data() -> None:
    row = one('2025-01-12,Pg *Loja Exemplo,"150,00"')

    assert row.installment_number is None
    assert row.total_installments is None


def test_title_with_comma_inside_quotes_is_not_split() -> None:
    row = one('2025-01-12,"Loja, Filial 2","10,00"')

    assert row.description == "Loja, Filial 2"
    assert row.amount == Decimal("-10.00")


def test_raw_data_keeps_the_original_line_fields() -> None:
    row = one('2025-01-15,Pagamento recebido,"- 500,00"')

    assert row.raw_data == {
        "date": "2025-01-15",
        "title": "Pagamento recebido",
        "amount": "- 500,00",
    }


def test_utf8_bom_in_header_is_accepted() -> None:
    rows = parse("\ufeff" + HEADER + '2025-01-26,Loja X,"7,97"\n')

    assert len(rows) == 1


def test_header_only_file_returns_no_rows() -> None:
    assert parse(HEADER) == []


def test_wrong_header_is_unknown_format() -> None:
    with pytest.raises(UnknownFormatError):
        parse("data,descricao,valor\n2025-01-26,Loja X,7.97\n")


def test_empty_file_is_unknown_format() -> None:
    with pytest.raises(UnknownFormatError):
        parse("")


@pytest.mark.parametrize(
    "line",
    [
        '26/01/2025,Loja X,"7,97"',  # data fora do formato YYYY-MM-DD
        "2025-01-26,Loja X,abc",  # valor inválido
        '2025-01-26,Loja X,"0,00"',  # valor zero não vira lançamento
        "2025-01-26,Loja X",  # coluna faltando
        '2025-01-26,Loja - Parcela 5/4,"10,00"',  # parcela maior que o total
    ],
)
def test_invalid_row_raises_with_line_number_and_without_leaking_data(line: str) -> None:
    with pytest.raises(InvalidRowError) as error:
        parse(HEADER + line + "\n")

    assert error.value.line_number == 2
    assert "Loja" not in str(error.value)
