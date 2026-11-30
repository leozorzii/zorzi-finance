"""Importer do CSV do extrato da conta Nubank.

Formato: cabeçalho `Data,Valor,Identificador,Descrição`; datas `DD/MM/AAAA`; valor já com sinal
e ponto decimal (`-9.00`, `2000.00`); `Identificador` é um UUID único por lançamento;
`Descrição` vem como `Tipo - detalhe` (ex.: `Compra no débito - CANTINA`) ou só `Tipo`
(`Pagamento de fatura`, `Aplicação RDB`, `Resgate RDB`).

O sinal do arquivo já segue a convenção do banco (saída < 0, entrada > 0), então não se inverte.
O texto original nunca é alterado: `bank_type` guarda o tipo, `description` guarda o detalhe
exatamente como veio (vazio se o banco não mandou) e `original_title` guarda a célula inteira.
"""

import csv
import io
import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.importers.base import InvalidRowError, ParsedTransaction, UnknownFormatError
from app.services.text import normalize_text

HEADER = ["data", "valor", "identificador", "descrição"]
BILL_PAYMENT_TYPE = "PAGAMENTO DE FATURA"
_SEPARATOR = " - "
_DATE = re.compile(r"^(\d{2})/(\d{2})/(\d{4})$")
_AMOUNT = re.compile(r"^-?\d+(\.\d+)?$")


def has_nubank_statement_header(text: str) -> bool:
    first_line = text.lstrip("﻿").splitlines()[0] if text.strip() else ""
    columns = next(csv.reader([first_line]), [])
    return [column.strip().lower() for column in columns] == HEADER


def parse(text: str) -> list[ParsedTransaction]:
    """Lê o conteúdo do CSV e devolve os lançamentos normalizados."""
    if not has_nubank_statement_header(text):
        raise UnknownFormatError("Formato não reconhecido como extrato da conta Nubank.")

    reader = csv.reader(io.StringIO(text.lstrip("﻿")))
    header = next(reader)  # linha 1
    rows: list[ParsedTransaction] = []
    for line_number, fields in enumerate(reader, start=2):
        if not fields:  # linha em branco
            continue
        rows.append(_parse_row(line_number, header, fields))
    return rows


def _parse_row(line_number: int, header: list[str], fields: list[str]) -> ParsedTransaction:
    if len(fields) != len(HEADER):
        raise InvalidRowError(line_number, "quantidade de colunas diferente do cabeçalho")
    raw_date, raw_amount, raw_id, title = fields

    posted_on = _parse_date(line_number, raw_date.strip())
    amount = _parse_amount(line_number, raw_amount.strip())
    external_id = raw_id.strip()
    if not external_id:
        raise InvalidRowError(line_number, "identificador vazio")
    if not title.strip():
        raise InvalidRowError(line_number, "descrição vazia")

    bank_type, separator, description = title.partition(_SEPARATOR)
    bank_type = bank_type.strip()
    return ParsedTransaction(
        date=posted_on,
        description=description if separator else "",
        original_title=title,
        amount=amount,
        type="debit" if amount < 0 else "credit",
        raw_data={name.strip(): value for name, value in zip(header, fields, strict=True)},
        is_bill_payment=normalize_text(bank_type) == BILL_PAYMENT_TYPE,
        bank_type=bank_type,
        external_id=external_id,
    )


def _parse_date(line_number: int, raw: str) -> date:
    match = _DATE.match(raw)
    if not match:
        raise InvalidRowError(line_number, "data fora do formato DD/MM/AAAA")
    day, month, year = (int(part) for part in match.groups())
    try:
        return date(year, month, day)
    except ValueError:
        raise InvalidRowError(line_number, "data inexistente") from None


def _parse_amount(line_number: int, raw: str) -> Decimal:
    """'-9.00' -> Decimal('-9.00'). Nunca usa float."""
    if not _AMOUNT.match(raw):
        raise InvalidRowError(line_number, "valor inválido")
    try:
        value = Decimal(raw)
    except InvalidOperation:
        raise InvalidRowError(line_number, "valor inválido") from None
    if value == 0:
        raise InvalidRowError(line_number, "valor inválido (zero)")
    return value
