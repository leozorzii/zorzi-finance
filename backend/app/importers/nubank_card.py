"""Importer do CSV da fatura do cartão Nubank.

Formato: cabeçalho `date,title,amount`; datas `YYYY-MM-DD`; valores com vírgula decimal entre
aspas (`"7,97"`), às vezes com espaço depois do sinal (`"- 821,85"`).
No arquivo, compra vem positiva e pagamento vem negativo; aqui invertemos para a convenção
do banco (saída < 0, entrada > 0).
"""

import re
from datetime import date

from app.importers.base import InvalidRowError, ParsedTransaction, UnknownFormatError
from app.importers.money import parse_comma_amount
from app.importers.rows import check_date, data_rows, header_columns
from app.services.text import normalize_text

HEADER = ["date", "title", "amount"]
BILL_PAYMENT_TITLE = "PAGAMENTO RECEBIDO"
_INSTALLMENT = re.compile(
    r"^(?P<name>.*?)\s*-\s*Parcela\s+(?P<number>\d+)/(?P<total>\d+)\s*$", re.I
)


def has_nubank_card_header(text: str) -> bool:
    return header_columns(text) == HEADER


def parse(text: str) -> list[ParsedTransaction]:
    """Lê o conteúdo do CSV e devolve os lançamentos normalizados."""
    if not has_nubank_card_header(text):
        raise UnknownFormatError("Formato não reconhecido como fatura do cartão Nubank.")

    return [_parse_row(line_number, fields) for line_number, _header, fields in data_rows(text)]


def _parse_row(line_number: int, fields: list[str]) -> ParsedTransaction:
    if len(fields) != len(HEADER):
        raise InvalidRowError(line_number, "quantidade de colunas diferente do cabeçalho")
    raw_date, title, raw_amount = (field.strip() for field in fields)

    try:
        purchase_date = date.fromisoformat(raw_date)
    except ValueError:
        raise InvalidRowError(line_number, "data fora do formato AAAA-MM-DD") from None

    check_date(line_number, purchase_date)

    csv_amount = parse_comma_amount(line_number, raw_amount)
    amount = -csv_amount  # compra (+) vira saída (-); pagamento (-) vira entrada (+)

    description, number, total = _split_installment(line_number, title)
    return ParsedTransaction(
        date=purchase_date,
        description=description,
        original_title=title,
        amount=amount,
        type="debit" if amount < 0 else "credit",
        raw_data={"date": fields[0], "title": fields[1], "amount": fields[2]},
        installment_number=number,
        total_installments=total,
        is_bill_payment=normalize_text(title).startswith(BILL_PAYMENT_TITLE),
    )


def _split_installment(line_number: int, title: str) -> tuple[str, int | None, int | None]:
    match = _INSTALLMENT.match(title)
    if match is None:
        return title, None, None
    number, total = int(match["number"]), int(match["total"])
    if not 1 <= number <= total:
        raise InvalidRowError(line_number, "número de parcela inválido")
    return match["name"] or title, number, total
