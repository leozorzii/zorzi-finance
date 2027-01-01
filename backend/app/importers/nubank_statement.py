"""Importer do CSV do extrato da conta Nubank.

Formato: cabeçalho `Data,Valor,Identificador,Descrição`; datas `DD/MM/AAAA`; valor já com sinal
e ponto decimal (`-9.00`, `2000.00`); `Identificador` é um UUID único por lançamento;
`Descrição` vem como `Tipo - detalhe` (ex.: `Compra no débito - CANTINA`) ou só `Tipo`
(`Pagamento de fatura`, `Aplicação RDB`, `Resgate RDB`).

O sinal do arquivo já segue a convenção do banco (saída < 0, entrada > 0), então não se inverte.
O texto original nunca é alterado: `bank_type` guarda o tipo, `description` guarda o detalhe
exatamente como veio (vazio se o banco não mandou) e `original_title` guarda a célula inteira.
"""

import re
from datetime import date

from app.importers.base import InvalidRowError, ParsedTransaction, UnknownFormatError
from app.importers.money import parse_dot_amount
from app.importers.rows import check_date, data_rows, header_columns
from app.services.text import normalize_text

HEADER = ["data", "valor", "identificador", "descrição"]
BILL_PAYMENT_TYPE = "PAGAMENTO DE FATURA"
_SEPARATOR = " - "
_DATE = re.compile(r"^(\d{2})/(\d{2})/(\d{4})$")


def has_nubank_statement_header(text: str) -> bool:
    return header_columns(text) == HEADER


def parse(text: str) -> list[ParsedTransaction]:
    """Lê o conteúdo do CSV e devolve os lançamentos normalizados."""
    if not has_nubank_statement_header(text):
        raise UnknownFormatError("Formato não reconhecido como extrato da conta Nubank.")

    rows: list[ParsedTransaction] = []
    first_seen: dict[str, int] = {}  # identificador -> linha
    for line_number, header, fields in data_rows(text):
        row = _parse_row(line_number, header, fields)
        # O identificador é a identidade do lançamento: repetido, só um deles poderia ser salvo.
        first = first_seen.setdefault(row.external_id, line_number)
        if first != line_number:
            raise InvalidRowError(line_number, f"identificador repetido (o mesmo da linha {first})")
        rows.append(row)
    return rows


def _parse_row(line_number: int, header: list[str], fields: list[str]) -> ParsedTransaction:
    if len(fields) != len(HEADER):
        raise InvalidRowError(line_number, "quantidade de colunas diferente do cabeçalho")
    raw_date, raw_amount, raw_id, title = fields

    posted_on = check_date(line_number, _parse_date(line_number, raw_date.strip()))
    amount = parse_dot_amount(line_number, raw_amount.strip())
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
