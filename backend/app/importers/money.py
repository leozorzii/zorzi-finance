"""A validação de valores de todos os importers.

Cada formato escreve o número de um jeito, e o padrão de cada um é estrito: na dúvida, o arquivo
é recusado em vez de interpretado. Depois valem as mesmas regras para todos: até 2 casas, nunca
zero e dentro do que cabe em `NUMERIC(12, 2)`. A mensagem nunca repete o valor.
"""

import re
from decimal import Decimal

from app.importers.base import InvalidRowError

MAX_AMOUNT = Decimal("9999999999.99")

# `[0-9]` em vez de `\d`, que também aceita dígitos de outros alfabetos.
# Fatura: "7,97", "- 821,85", "1.108,96". O ponto de milhar só vale com a vírgula presente: sem
# essa exigência, "7.975" viraria sete mil.
_COMMA = re.compile(r"-? *(?:[0-9]+(?:,[0-9]+)?|[0-9]{1,3}(?:\.[0-9]{3})+,[0-9]+)")
# Extrato: "-9.00", "2000.00".
_DOT = re.compile(r"-?[0-9]+(?:\.[0-9]+)?")


def parse_comma_amount(line_number: int, raw: str) -> Decimal:
    """Vírgula decimal e ponto de milhar opcional. Nunca usa float."""
    if not _COMMA.fullmatch(raw):
        raise InvalidRowError(line_number, "valor fora do formato 1.108,96")
    return _checked(line_number, raw.replace(" ", "").replace(".", "").replace(",", "."))


def parse_dot_amount(line_number: int, raw: str) -> Decimal:
    """Ponto decimal, sem separador de milhar. Nunca usa float."""
    if not _DOT.fullmatch(raw):
        raise InvalidRowError(line_number, "valor fora do formato 1234.56")
    return _checked(line_number, raw)


def _checked(line_number: int, number: str) -> Decimal:
    value = Decimal(number)
    if len(number.partition(".")[2]) > 2:
        raise InvalidRowError(line_number, "valor com mais de 2 casas decimais")
    if abs(value) > MAX_AMOUNT:
        raise InvalidRowError(line_number, "valor acima do limite de 9.999.999.999,99")
    if value == 0:
        raise InvalidRowError(line_number, "valor zero")
    return value
