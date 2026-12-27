"""Lê o plano anual de despesas de uma planilha .xlsx (aba ANUAL). Função pura: bytes -> AnnualPlan.

Não é um extrato: cada linha diz quanto se pretende gastar por mês, então nada aqui vira lançamento.

A estrutura é reconhecida pelo conteúdo, nunca pelo número da linha, porque a planilha ensina a
inserir contas no meio dos grupos. O app não calcula fórmulas: usa o resultado que o Excel guardou,
e uma fórmula sem resultado é um erro. Tratá-la como zero sumiria com dinheiro sem avisar.

As mensagens de erro citam a coordenada (`F32`), nunca o nome da conta nem o valor.
"""

import io
import re
import warnings
import zipfile
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from itertools import product

from openpyxl import load_workbook
from openpyxl.utils import coordinate_to_tuple, get_column_letter, range_boundaries
from openpyxl.worksheet._read_only import ReadOnlyWorksheet
from openpyxl.worksheet._reader import FORMULA_TAG, ROW_TAG
from openpyxl.xml.functions import iterparse

from app.services.text import normalize_text

MAX_FILE_BYTES = 5 * 1024 * 1024
# Um .xlsx é um zip: poucos KB podem virar gigabytes na memória.
MAX_UNZIPPED_BYTES = 50 * 1024 * 1024
MAX_ROWS = 2000
# Um texto compartilhado é guardado uma vez no arquivo, mas pode aparecer em todas as linhas: sem
# estes tetos, a prévia de poucos KB devolveria gigabytes.
MAX_TEXT = 200  # nome da conta e do grupo
MAX_TOTAL_TEXT = 100_000  # soma dos nomes e grupos de todas as linhas
# A tela Metas consulta até 2099, e o fim do plano fica em janeiro do ano seguinte.
FIRST_YEAR, LAST_YEAR = 2000, 2098

SHEET = "ANUAL"
MONTHS = (
    "janeiro", "fevereiro", "março", "abril", "maio", "junho",
    "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
)  # fmt: skip
_FIRST_LABEL = "3. DESPESAS E DESEMBOLSOS"
_LAST_LABEL = "TOTAL DESEMBOLSOS"
_LABEL, _MONTHS, _GROUP = 0, slice(1, 13), 15  # colunas A, B a M e P
# "3.1 MORADIA" é um grupo; "3.1.1 ALUGUEL" é uma conta.
_SUBTOTAL_LABEL = re.compile(r"\d+\.\d+(?![.\d])")

_BAD_HEADER = "As células B2:M2 deveriam ter os 12 meses de um ano, de janeiro em diante."
_CORRUPTED = "O arquivo não é uma planilha .xlsx ou está corrompido."

_ZERO = Decimal("0.00")
# Uma conta que daria zero pode sobrar como -2.7E-17 no Excel; menos que isso já é um negativo.
_NOISE = Decimal("0.000001")
_CENT = Decimal("0.01")
_LIMIT = Decimal(10) ** 10  # o que cabe em NUMERIC(12, 2)
# Só a folga para o ruído do float que o Excel guarda: um centésimo de centavo.
_TOLERANCE = Decimal("0.0001")

# O openpyxl avisa de recursos que não entende, e um dos avisos cita o valor da célula.
warnings.filterwarnings("ignore", module=r"openpyxl(\.|$)")


class AnnualPlanError(Exception):
    """A planilha não pôde ser lida. A mensagem é para o usuário."""


class AnnualPlanTooLargeError(AnnualPlanError):
    pass


@dataclass(frozen=True)
class PlanLine:
    row: int  # número da linha na planilha
    name: str
    group: str
    amounts: tuple[Decimal, ...]  # janeiro a dezembro, em centavos exatos

    @property
    def total(self) -> Decimal:
        return sum(self.amounts, _ZERO)


@dataclass(frozen=True)
class AnnualPlan:
    year: int
    lines: tuple[PlanLine, ...]

    @property
    def totals(self) -> tuple[Decimal, ...]:
        """O total de cada mês: a soma das linhas, já conferida com o total da planilha."""
        return tuple(
            sum(month, _ZERO) for month in zip(*(x.amounts for x in self.lines), strict=True)
        )

    @property
    def lines_with_value(self) -> tuple[PlanLine, ...]:
        return tuple(line for line in self.lines if line.total)


@dataclass(frozen=True)
class _Cell:
    coordinate: str
    is_formula: bool
    value: object  # numa fórmula, o resultado guardado

    def check_result(self) -> None:
        if self.is_formula and self.value is None:
            raise AnnualPlanError(
                f"A fórmula da célula {self.coordinate} não tem o resultado guardado. "
                "Abra a planilha no Excel ou LibreOffice, salve e envie de novo."
            )

    @property
    def too_long(self) -> bool:
        return isinstance(self.value, str) and len(self.value) > MAX_TEXT

    def text(self) -> str:
        self.check_result()
        # Antes de qualquer cópia ou normalização do texto.
        if self.too_long:
            raise AnnualPlanError(f"O texto da célula {self.coordinate} é longo demais.")
        return "" if self.value is None else str(self.value).strip()

    def amount(self) -> Decimal:
        """O valor exato da célula, ainda sem arredondar. Vazia é zero."""
        self.check_result()
        if self.value is None:
            return _ZERO
        # bool é um int para o Python, mas VERDADEIRO não é dinheiro.
        if isinstance(self.value, bool) or not isinstance(self.value, int | float):
            raise AnnualPlanError(f"A célula {self.coordinate} não tem um número.")
        amount = Decimal(str(self.value))
        if not amount.is_finite() or abs(amount) >= _LIMIT:
            raise AnnualPlanError(f"O valor da célula {self.coordinate} é alto demais.")
        if amount < -_NOISE:
            raise AnnualPlanError(f"O valor da célula {self.coordinate} é negativo.")
        return max(amount, _ZERO)


_Row = Sequence[_Cell]


def read_annual_plan(content: bytes) -> AnnualPlan:
    rows = _load(content)
    if len(rows) < 2:
        raise AnnualPlanError(_BAD_HEADER)
    year = _read_year(rows[1])
    if normalize_text(rows[1][_GROUP].text()) != "GRUPO":
        raise AnnualPlanError("A célula P2 deveria ter o título GRUPO.")
    first, last = _find_expenses(rows)

    lines = []
    month_sums = [_ZERO] * 12
    subtotal: _Row | None = None  # o grupo que está sendo somado
    group_sums = [_ZERO] * 12
    text_size = 0
    for number, row in enumerate(rows[first + 1 : last], start=first + 2):
        group = row[_GROUP].text()
        if not group and _SUBTOTAL_LABEL.match(row[_LABEL].text()):
            _check_sums(subtotal, group_sums)
            subtotal, group_sums = row, [_ZERO] * 12
            continue
        amounts = [cell.amount() for cell in row[_MONTHS]]
        if not group:
            if any(amounts):
                raise AnnualPlanError(f"A linha {number} tem valor, mas não tem grupo (coluna P).")
            continue
        group_sums = [a + b for a, b in zip(group_sums, amounts, strict=True)]
        month_sums = [a + b for a, b in zip(month_sums, amounts, strict=True)]
        name = row[_LABEL].text()
        text_size += len(name) + len(group)
        if text_size > MAX_TOTAL_TEXT:
            raise AnnualPlanError("Os nomes e grupos das despesas têm texto demais.")
        lines.append(PlanLine(number, name, group, tuple(map(_cents, amounts))))
    _check_sums(subtotal, group_sums)
    _check_sums(rows[first], month_sums)
    _check_sums(rows[last], month_sums)

    plan = AnnualPlan(year, tuple(lines))
    if not plan.lines_with_value:
        raise AnnualPlanError("O plano não tem nenhum valor para importar.")
    for cell, total in zip(rows[last][_MONTHS], plan.totals, strict=True):
        if total >= _LIMIT:
            raise AnnualPlanError(f"O valor da célula {cell.coordinate} é alto demais.")
    return plan


def _cents(amount: Decimal) -> Decimal:
    return amount.quantize(_CENT, ROUND_HALF_UP)


def _load(content: bytes) -> list[_Row]:
    """As primeiras linhas da aba, juntando a fórmula e o resultado guardado de cada célula."""
    if len(content) > MAX_FILE_BYTES:
        raise AnnualPlanTooLargeError("Arquivo maior que 5 MB.")
    # A biblioteca levanta exceções de vários tipos com arquivo corrompido (zip, XML, chave que
    # falta), e a mensagem delas pode citar o conteúdo.
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            unzipped = sum(item.file_size for item in archive.infolist())
        if unzipped > MAX_UNZIPPED_BYTES:
            raise AnnualPlanTooLargeError("A planilha descompactada passa de 50 MB.")
        results, formulas = _read_sheet(content)
    except AnnualPlanError:
        raise
    except Exception:
        raise AnnualPlanError(_CORRUPTED) from None

    rows = []
    for number, result_row in enumerate(results, start=1):
        row = []
        for column, result in enumerate(result_row, start=1):
            coordinate = f"{get_column_letter(column)}{number}"
            row.append(_Cell(coordinate, (number, column) in formulas, _result(result)))
        rows.append(row)
    return rows


def _result(cell) -> object:
    """O openpyxl devolve None para "nunca calculada" e para "o resultado é um texto vazio"."""
    return "" if cell.value is None and cell.data_type == "str" else cell.value


def _read_sheet(content: bytes) -> tuple[list[tuple], set[tuple[int, int]]]:
    """Os resultados guardados e quais células vêm de uma fórmula."""
    # `read_only` lê em fluxo, só a aba pedida, sem montar a planilha inteira na memória.
    # `data_only` entrega o resultado sem interpretar a fórmula: traduzir uma fórmula compartilhada
    # longa para cada célula que a repete custaria horas num arquivo malfeito.
    workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    try:
        if SHEET not in workbook.sheetnames:
            raise AnnualPlanError(f"A planilha não tem a aba {SHEET}.")
        sheet = workbook[SHEET]
        # A aba pode declarar um tamanho errado; sem isto, o openpyxl confiaria nele.
        sheet.reset_dimensions()
        formulas = _scan_sheet(sheet)
        return list(sheet.iter_rows(min_row=1, max_row=MAX_ROWS, max_col=_GROUP + 1)), formulas
    finally:
        workbook.close()


def _scan_sheet(sheet: ReadOnlyWorksheet) -> set[tuple[int, int]]:
    """Confere o XML da aba e devolve as células com fórmula.

    Cada linha aparece uma vez, em ordem, e cada célula uma vez, dentro da linha dela. Num XML
    corrompido, o openpyxl aceita uma célula repetida (fica a última) ou escrita dentro de outra
    linha: o dinheiro mudaria de conta sem mudar total nenhum.

    O endereço (`r`) é opcional: sem ele, o openpyxl põe a célula ao lado da anterior. A contagem
    aqui precisa ser a mesma que a dele.
    """
    formulas: set[tuple[int, int]] = set()
    in_array: set[tuple[int, int]] = set()
    previous = 0
    with sheet._get_source() as source:
        for _, element in iterparse(source):
            if element.tag != ROW_TAG:
                continue
            number = int(element.get("r", previous + 1))
            if number > MAX_ROWS:
                break
            cells = set()
            column = 0
            for cell in element:  # o openpyxl trata como célula tudo o que está na linha
                if address := cell.get("r"):
                    row, column = coordinate_to_tuple(address)
                else:
                    row, column = number, column + 1
                if row != number or (row, column) in cells:
                    raise AnnualPlanError(_CORRUPTED)
                cells.add((row, column))
                formula = cell.find(FORMULA_TAG)
                if formula is None or column > _GROUP + 1:
                    continue
                formulas.add((row, column))
                # Matriz e tabela de dados preenchem um intervalo, mas só a primeira célula dele
                # traz a fórmula no arquivo.
                if formula.get("t") in ("array", "dataTable") and formula.get("ref"):
                    _cover(in_array, formula.get("ref"))
            if number <= previous:
                raise AnnualPlanError(_CORRUPTED)
            previous = number
            element.clear()  # já conferida: não acumula a aba inteira na memória
    return formulas | in_array


def _cover(cells: set[tuple[int, int]], ref: str) -> None:
    """Junta a `cells` as células do intervalo que o app lê.

    O Excel não permite matrizes sobrepostas. Recusar na primeira célula repetida também limita o
    trabalho ao tamanho da aba, por mais fórmulas que o arquivo tenha.
    """
    first_column, first_row, last_column, last_row = range_boundaries(ref)
    for cell in product(
        range(first_row, min(last_row, MAX_ROWS) + 1),
        range(first_column, min(last_column, _GROUP + 1) + 1),
    ):
        if cell in cells:
            raise AnnualPlanError(_CORRUPTED)
        cells.add(cell)


def _read_year(header: _Row) -> int:
    months = []
    for cell in header[_MONTHS]:
        cell.check_result()
        months.append((cell.value.year, cell.value.month) if isinstance(cell.value, date) else None)
    year = months[0][0] if months[0] else 0
    if not FIRST_YEAR <= year <= LAST_YEAR or months != [(year, month) for month in range(1, 13)]:
        raise AnnualPlanError(_BAD_HEADER)
    return year


def _find_expenses(rows: Sequence[_Row]) -> tuple[int, int]:
    """Os índices da primeira e da última linha do bloco de despesas."""

    def find(label: str, start: int) -> int:
        for index in range(start, len(rows)):
            cell = rows[index][_LABEL]
            # Um texto enorme não é o rótulo (pode ser uma nota), e normalizá-lo custaria caro.
            if not cell.too_long and normalize_text(str(cell.value or "")) == label:
                return index
        # O rótulo procurado pode ser uma fórmula que ninguém calculou.
        for row in rows[start:]:
            row[_LABEL].check_result()
        raise AnnualPlanError(
            f"A coluna A não tem a linha “{label}” (até a linha {MAX_ROWS} da aba {SHEET})."
        )

    first = find(_FIRST_LABEL, 0)
    return first, find(_LAST_LABEL, first + 1)


def _check_sums(expected: _Row | None, sums: Sequence[Decimal]) -> None:
    """Confere, antes de arredondar, um subtotal (ou o total) com a soma das linhas dele."""
    if expected is None:
        return
    for month, cell, total in zip(MONTHS, expected[_MONTHS], sums, strict=True):
        if abs(cell.amount() - total) > _TOLERANCE:
            raise AnnualPlanError(
                f"Em {month}, a soma das linhas não bate com o total da célula {cell.coordinate}."
            )
