"""Gera em memória uma planilha de plano anual, com dados inventados.

Nenhum .xlsx entra no repositório (`scripts/check_private_files.py`), então a planilha dos testes
nasce aqui. O openpyxl grava a fórmula mas não o resultado dela; o Excel grava os dois. Para imitar
o Excel, `to_bytes` escreve o resultado no XML de cada célula (`<f>` e `<v>`).

Os testes de ponta a ponta usam o mesmo gerador:

    uv run python -m tests.plan_workbook SAIDA.xlsx
"""

import io
import sys
import zipfile
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from xml.etree import ElementTree

from openpyxl import Workbook
from openpyxl.utils.datetime import to_excel

MONTH_COLUMNS = "BCDEFGHIJKLM"
YEAR = 2027
_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"


@dataclass(frozen=True)
class Formula:
    """Uma fórmula e o resultado que o Excel teria guardado. None = nunca foi calculada."""

    text: str
    result: float | str | datetime | None


@dataclass(frozen=True)
class Account:
    """Uma linha de conta: o rótulo e os 12 valores (None = célula vazia)."""

    label: str
    amounts: Sequence[object]


def same(amount: object) -> list[object]:
    return [amount] * 12


def only(**months: object) -> list[object]:
    """`only(m3=10)`: valor só em março."""
    return [months.get(f"m{number}") for number in range(1, 13)]


# Valores inventados. Moradia tem centavos que o float não representa bem (0.1 + 0.2).
GROUPS: list[tuple[str, list[Account]]] = [
    (
        "MORADIA",
        [
            Account("3.1.1 ALUGUEL", same(1000.1)),
            Account("3.1.2 ENERGIA", [200.2, 190.35, *[180.7] * 10]),
            Account("3.1.3 IPTU", same(None)),
        ],
    ),
    (
        "ALIMENTAÇÃO",
        [
            Account("3.2.1 SUPERMERCADO", [800, 850.5, *[900] * 10]),
            Account("3.2.2 RESTAURANTES", [100.25, None, *[120] * 10]),
        ],
    ),
    ("EDUCAÇÃO", [Account("3.3.1 CURSOS", [None] * 3 + [70.15] * 6 + [None] * 3)]),
    (
        "LAZER",
        [Account("3.4.1 STREAMING", same(Formula("=20.05+10.25", 30.3)))],
    ),
    ("RESERVA", [Account("3.5.1 APORTES", same(300))]),
]


def _number(value: object) -> Decimal:
    if isinstance(value, Formula):
        value = value.result
    return Decimal(str(value)) if value is not None else Decimal(0)


@dataclass
class PlanSheet:
    """As células da aba ANUAL. Os testes mudam `cells` à vontade antes de `to_bytes`."""

    cells: dict[str, object] = field(default_factory=dict)
    rows: dict[str, int] = field(default_factory=dict)  # rótulo -> número da linha

    def put_row(self, row: int, label: object, amounts: Sequence[object], group: str | None = None):
        self.cells[f"A{row}"] = label
        for column, amount in zip(MONTH_COLUMNS, amounts, strict=True):
            self.cells[f"{column}{row}"] = amount
        self.cells[f"P{row}"] = group

    def to_bytes(
        self,
        *,
        calculated: bool = True,
        title: str = "ANUAL",
        patch: Callable[[str], str] = lambda xml: xml,
    ) -> bytes:
        """`calculated=False` é o arquivo salvo por um programa que não calcula fórmulas.

        `patch` muda o XML da aba, para imitar o que o openpyxl não sabe escrever.
        """
        workbook = Workbook()
        sheet = workbook.active
        sheet.title = title
        for coordinate, value in self.cells.items():
            if value is None:
                continue
            sheet[coordinate] = value.text if isinstance(value, Formula) else value
            if coordinate[1:] == "2":
                sheet[coordinate].number_format = "mmm-yy"
        buffer = io.BytesIO()
        workbook.save(buffer)
        return self._with_results(buffer.getvalue(), patch) if calculated else buffer.getvalue()

    def _with_results(self, content: bytes, patch: Callable[[str], str]) -> bytes:
        ElementTree.register_namespace("", _NS)
        output = io.BytesIO()
        with (
            zipfile.ZipFile(io.BytesIO(content)) as source,
            zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target,
        ):
            for name in source.namelist():
                data = source.read(name)
                if name == "xl/worksheets/sheet1.xml":
                    data = patch(self._fill_results(data).decode()).encode()
                target.writestr(name, data)
        return output.getvalue()

    def _fill_results(self, xml: bytes) -> bytes:
        root = ElementTree.fromstring(xml)
        for cell in root.iter(f"{{{_NS}}}c"):
            formula = self.cells.get(cell.get("r", ""))
            if not isinstance(formula, Formula) or formula.result is None:
                continue
            result = formula.result
            if isinstance(result, datetime):
                result = to_excel(result)
            elif isinstance(result, str):
                cell.set("t", "e" if result.startswith("#") else "str")
            value = cell.find(f"{{{_NS}}}v")
            if value is None:
                value = ElementTree.SubElement(cell, f"{{{_NS}}}v")
            value.text = str(result)
        return ElementTree.tostring(root, encoding="utf-8", xml_declaration=True)


def plan_sheet(
    groups: Sequence[tuple[str, Sequence[Account]]] = GROUPS,
    *,
    year: int = YEAR,
    income_rows: int = 2,
) -> PlanSheet:
    """Monta a aba com a estrutura da planilha real: fórmulas nos rótulos, subtotais e totais."""
    sheet = PlanSheet()
    sheet.cells["A1"] = "PLANO FICTÍCIO"
    sheet.cells["A2"] = "ENTRADAS/PERÍODO"
    sheet.cells["B2"] = datetime(year, 1, 1)
    for offset, column in enumerate(MONTH_COLUMNS[1:], start=1):
        text = f"=DATE(YEAR($B$2),MONTH($B$2)+{offset},1)"
        sheet.cells[f"{column}2"] = Formula(text, datetime(year, offset + 1, 1))
    sheet.cells["P2"] = "GRUPO"
    sheet.put_row(3, "2. RECEITAS", same(5000))
    row = 4
    for number in range(1, income_rows + 1):
        sheet.put_row(row, f"2.{number} SALÁRIO", same(2500))
        row += 1

    expenses_row = row
    row += 1
    subtotal_rows = []
    totals = [Decimal(0)] * 12
    for index, (group, accounts) in enumerate(groups, start=1):
        subtotal_row = row
        subtotal_rows.append(subtotal_row)
        row += 1
        subtotals = [Decimal(0)] * 12
        for account in accounts:
            sheet.put_row(row, account.label, account.amounts, group)
            sheet.rows[account.label] = row
            subtotals = [
                total + _number(amount)
                for total, amount in zip(subtotals, account.amounts, strict=True)
            ]
            row += 1
        sheet.rows[group] = subtotal_row
        sheet.put_row(
            subtotal_row,
            Formula(f'="3.{index} "&$A$200', f"3.{index} {group}"),
            [
                Formula(f"=SUM({column}{subtotal_row + 1}:{column}{row - 1})", float(subtotal))
                for column, subtotal in zip(MONTH_COLUMNS, subtotals, strict=True)
            ],
        )
        totals = [a + b for a, b in zip(totals, subtotals, strict=True)]

    def total_formulas(text: str) -> list[Formula]:
        return [
            Formula(text.replace("@", column), float(total))
            for column, total in zip(MONTH_COLUMNS, totals, strict=True)
        ]

    sheet.put_row(
        expenses_row,
        "3. DESPESAS E DESEMBOLSOS",
        total_formulas("=" + "+".join(f"@{number}" for number in subtotal_rows)),
    )
    sheet.put_row(row, "TOTAL DESEMBOLSOS", total_formulas(f"=@{expenses_row}"))
    sheet.rows["TOTAL"] = row
    # Abaixo do total há resumos, com valor e sem grupo: não são contas.
    sheet.put_row(row + 1, "SALDO DO MÊS", same(Formula("=1-2", -1.5)))
    return sheet


if __name__ == "__main__":
    Path(sys.argv[1]).write_bytes(plan_sheet().to_bytes())
