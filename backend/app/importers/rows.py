"""A leitura do CSV e as conferências que valem para todos os importers.

Arquivo malformado vira `InvalidRowError` com a linha, nunca uma exceção solta. A linha conta o
cabeçalho como 1, e a mensagem não repete o que veio no arquivo.
"""

import csv
import io
from collections.abc import Iterator
from datetime import date

from app.importers.base import InvalidRowError

# Folga de sobra para qualquer extrato real. Fora disso, o cálculo da fatura e dos períodos
# estouraria o calendário.
MIN_DATE = date(1900, 1, 1)
MAX_DATE = date(2100, 12, 31)

# O `csv` recusa campos acima de 128 KB e outras quebras da estrutura.
_UNREADABLE = "linha malformada ou grande demais"


def header_columns(text: str) -> list[str]:
    """As colunas da primeira linha, sem espaços nas pontas e em minúsculas."""
    text = text.lstrip("\ufeff")
    nul = text.find("\x00")  # o Postgres não grava o caractere nulo
    if nul != -1:
        raise InvalidRowError(text.count("\n", 0, nul) + 1, "caractere nulo no arquivo")
    first_line = next(iter(text.splitlines()), "")
    try:
        columns = next(csv.reader([first_line]), [])
    except csv.Error:
        raise InvalidRowError(1, _UNREADABLE) from None
    return [column.strip().lower() for column in columns]


def data_rows(text: str) -> Iterator[tuple[int, list[str], list[str]]]:
    """(número da linha, cabeçalho, campos) de cada linha não vazia depois do cabeçalho."""
    reader = csv.reader(io.StringIO(text.lstrip("\ufeff")))
    line_number = 1
    try:
        header = next(reader)
        for line_number, fields in enumerate(reader, start=2):
            if fields:
                yield line_number, header, fields
    except csv.Error:
        # O erro é da linha seguinte à última lida (o cabeçalho já foi conferido).
        raise InvalidRowError(line_number + 1, _UNREADABLE) from None


def check_date(line_number: int, value: date) -> date:
    if not MIN_DATE <= value <= MAX_DATE:
        raise InvalidRowError(line_number, "data fora do intervalo aceito (1900 a 2100)")
    return value
