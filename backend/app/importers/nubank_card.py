"""Importer do CSV da fatura do cartão Nubank.

Formato: cabeçalho `date,title,amount`; datas `YYYY-MM-DD`; valores com vírgula decimal entre
aspas (`"7,97"`), às vezes com espaço depois do sinal (`"- 821,85"`).
No arquivo, compra vem positiva e pagamento vem negativo; aqui invertemos para a convenção
do banco (saída < 0, entrada > 0).
"""

import csv
import io
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.importers.base import InvalidRowError, ParsedTransaction, UnknownFormatError
from app.services.text import normalize_text

HEADER = ["date", "title", "amount"]
BILL_PAYMENT_TITLE = "PAGAMENTO RECEBIDO"
_INSTALLMENT = re.compile(
    r"^(?P<name>.*?)\s*-\s*Parcela\s+(?P<number>\d+)/(?P<total>\d+)\s*$", re.I
)


def has_nubank_card_header(text: str) -> bool:
    first_line = text.lstrip("\ufeff").splitlines()[0] if text.strip() else ""
    columns = next(csv.reader([first_line]), [])
    return [column.strip().lower() for column in columns] == HEADER


def parse(text: str) -> list[ParsedTransaction]:
    """Lê o conteúdo do CSV e devolve os lançamentos normalizados."""
    if not has_nubank_card_header(text):
        raise UnknownFormatError("Formato não reconhecido como fatura do cartão Nubank.")

    reader = csv.reader(io.StringIO(text.lstrip("\ufeff")))
    next(reader)  # cabeçalho (linha 1)
    rows: list[ParsedTransaction] = []
    for line_number, fields in enumerate(reader, start=2):
        if not fields:  # linha em branco
            continue
        rows.append(_parse_row(line_number, fields))
    return rows


def _parse_row(line_number: int, fields: list[str]) -> ParsedTransaction:
    if len(fields) != len(HEADER):
        raise InvalidRowError(line_number, "quantidade de colunas diferente do cabeçalho")
    raw_date, title, raw_amount = (field.strip() for field in fields)

    try:
        purchase_date = date.fromisoformat(raw_date)
    except ValueError:
        raise InvalidRowError(line_number, "data fora do formato AAAA-MM-DD") from None

    csv_amount = _parse_amount(line_number, raw_amount)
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


def _parse_amount(line_number: int, raw: str) -> Decimal:
    """'7,97' -> 7.97; '- 821,85' -> -821.85; '1.108,96' -> 1108.96. Nunca usa float."""
    cleaned = raw.replace(" ", "").replace(".", "").replace(",", ".")
    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        raise InvalidRowError(line_number, "valor inválido") from None
    if not value.is_finite() or value == 0:
        raise InvalidRowError(line_number, "valor inválido ou zerado")
    return value


def _split_installment(line_number: int, title: str) -> tuple[str, int | None, int | None]:
    match = _INSTALLMENT.match(title)
    if match is None:
        return title, None, None
    number, total = int(match["number"]), int(match["total"])
    if not 1 <= number <= total:
        raise InvalidRowError(line_number, "número de parcela inválido")
    return match["name"] or title, number, total
