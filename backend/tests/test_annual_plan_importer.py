"""Leitura do plano anual: cada centavo da planilha, ou um erro com a coordenada."""

import io
import zipfile
from dataclasses import replace
from datetime import datetime
from decimal import Decimal

import pytest

from app import plan_check
from app.importers import annual_plan
from app.importers.annual_plan import AnnualPlanError, AnnualPlanTooLargeError, read_annual_plan
from tests.plan_workbook import (
    GROUPS,
    MONTH_COLUMNS,
    Account,
    Formula,
    PlanSheet,
    only,
    plan_sheet,
    same,
)


def D(value: str) -> Decimal:
    return Decimal(value)


def error_of(sheet: PlanSheet, **options) -> str:
    with pytest.raises(AnnualPlanError) as caught:
        read_annual_plan(sheet.to_bytes(**options))
    return str(caught.value)


# --- O que é lido -----------------------------------------------------------------------------


def test_every_month_matches_the_spreadsheet_total():
    plan = read_annual_plan(plan_sheet().to_bytes())

    assert plan.year == 2027
    # Somados à mão: aluguel + energia + mercado + restaurante + curso + streaming + aporte.
    assert plan.totals == (
        D("2430.85"),
        D("2371.25"),
        D("2531.10"),
        *[D("2601.25")] * 6,
        *[D("2531.10")] * 3,
    )
    for month in range(12):
        assert sum(line.amounts[month] for line in plan.lines) == plan.totals[month]


def test_lines_keep_row_name_group_and_exact_amounts():
    sheet = plan_sheet()
    plan = read_annual_plan(sheet.to_bytes())

    lines = {line.name: line for line in plan.lines}
    market = lines["3.2.1 SUPERMERCADO"]
    assert (market.row, market.group) == (sheet.rows["3.2.1 SUPERMERCADO"], "ALIMENTAÇÃO")
    assert market.amounts[:3] == (D("800.00"), D("850.50"), D("900.00"))
    # Fórmula: vale o resultado guardado.
    assert lines["3.4.1 STREAMING"].amounts == (D("30.30"),) * 12
    # A conta vazia existe, mas não tem o que importar.
    assert lines["3.1.3 IPTU"].total == 0
    assert "3.1.3 IPTU" not in [line.name for line in plan.lines_with_value]
    assert len(plan.lines_with_value) == len(plan.lines) - 1


def test_account_inserted_in_the_middle_of_a_group():
    market, restaurants = GROUPS[1][1]
    fair = Account("FEIRA LIVRE", only(m1=55.55, m12=10))  # sem numeração, como quem insere à mão
    groups = [GROUPS[0], ("ALIMENTAÇÃO", [market, fair, restaurants]), *GROUPS[2:]]

    before = read_annual_plan(plan_sheet().to_bytes())
    after = read_annual_plan(plan_sheet(groups, income_rows=7).to_bytes())

    assert after.totals[0] - before.totals[0] == D("55.55")
    assert after.totals[11] - before.totals[11] == D("10.00")
    assert after.totals[1:11] == before.totals[1:11]
    assert [line.name for line in after.lines][4] == "FEIRA LIVRE"


def test_cents_round_half_up_after_the_check():
    # 30 linhas de 0,005: arredondar antes de conferir acusaria 15 centavos que não existem.
    accounts = [Account(f"3.1.{n} CONTA", same(0.005)) for n in range(1, 31)]

    plan = read_annual_plan(plan_sheet([("MORADIA", accounts)]).to_bytes())

    assert plan.lines[0].amounts[0] == D("0.01")
    assert plan.totals[0] == D("0.30")  # o total é a soma do que será gravado


@pytest.mark.parametrize(
    ("amount", "expected"),
    [(1.0049, "1.00"), (1.005, "1.01"), (1.0051, "1.01"), (2.675, "2.68"), (0.1 + 0.2, "0.30")],
)
def test_cent_rounding(amount, expected):
    groups = [("MORADIA", [Account("3.1.1 A", same(amount))])]

    assert read_annual_plan(plan_sheet(groups).to_bytes()).totals[0] == D(expected)


def test_labels_may_differ_in_case_accents_and_spaces():
    sheet = plan_sheet()
    sheet.cells[f"A{sheet.rows['TOTAL']}"] = " Total  desembolsos "
    sheet.cells["P2"] = "Grupo"

    assert read_annual_plan(sheet.to_bytes()).totals[0] == D("2430.85")


# --- O que é recusado -------------------------------------------------------------------------


def test_file_without_saved_results_is_an_error_and_not_zeros():
    message = error_of(plan_sheet(), calculated=False)

    assert "Excel ou LibreOffice" in message


@pytest.mark.parametrize("where", ["3.4.1 STREAMING", "ALIMENTAÇÃO", "TOTAL"])
def test_a_single_formula_without_result_is_an_error(where):
    sheet = plan_sheet()
    coordinate = f"F{sheet.rows[where]}"
    sheet.cells[coordinate] = Formula("=1+1", None)

    message = error_of(sheet)

    assert coordinate in message and "Excel ou LibreOffice" in message


def test_label_formula_without_result_is_an_error():
    sheet = plan_sheet()
    coordinate = f"A{sheet.rows['ALIMENTAÇÃO']}"
    sheet.cells[coordinate] = replace(sheet.cells[coordinate], result=None)

    assert coordinate in error_of(sheet)


@pytest.mark.parametrize(
    "value",
    [
        "SEGREDO",
        "12,50",
        " ",
        True,
        datetime(2027, 1, 1),
        -987.65,
        Formula("=X", "#REF!"),
        Formula("=X", "SEGREDO"),
    ],
)
def test_bad_cell_shows_only_the_coordinate(value):
    sheet = plan_sheet()
    coordinate = f"F{sheet.rows['3.2.1 SUPERMERCADO']}"
    sheet.cells[coordinate] = value

    message = error_of(sheet)

    assert coordinate in message
    for secret in ("SEGREDO", "12,50", "987", "REF", "SUPERMERCADO"):
        assert secret not in message


def test_value_without_group_is_an_error():
    sheet = plan_sheet()
    row = sheet.rows["3.2.2 RESTAURANTES"]
    sheet.cells[f"P{row}"] = None

    message = error_of(sheet)

    assert f"linha {row}" in message and "RESTAURANTES" not in message


def test_empty_row_without_group_is_ignored():
    sheet = plan_sheet()
    sheet.cells[f"P{sheet.rows['3.1.3 IPTU']}"] = None

    assert read_annual_plan(sheet.to_bytes()).totals[0] == D("2430.85")


def test_value_typed_over_a_subtotal_is_an_error():
    """O total da planilha some junto com o erro, então só a conferência do subtotal o vê."""
    sheet = plan_sheet()
    subtotal, total = sheet.rows["EDUCAÇÃO"], sheet.rows["TOTAL"]
    sheet.cells[f"B{subtotal}"] = 10
    sheet.cells[f"B{sheet.rows['LAZER']}"] = Formula("=X", 20.3)  # compensa no total

    message = error_of(sheet)

    assert f"B{subtotal}" in message and f"B{total}" not in message


def test_total_that_does_not_match_names_the_month():
    sheet = plan_sheet()
    sheet.cells[f"D{sheet.rows['TOTAL']}"] = Formula("=X", 2531.11)  # 1 centavo a mais

    message = error_of(sheet)

    assert "março" in message and "2531" not in message


@pytest.mark.parametrize("difference", [0.002, -0.002, 0.01, 1000])
def test_the_expenses_row_is_checked_too(difference):
    """`3. DESPESAS…` e `TOTAL DESEMBOLSOS` são dois totais: os dois precisam bater."""
    sheet = plan_sheet()
    row = sheet.rows["MORADIA"] - 1
    sheet.cells[f"B{row}"] = Formula("=X", 2430.85 + difference)

    assert f"B{row}" in error_of(sheet)


def test_empty_text_from_a_formula_does_not_ask_to_save_again():
    sheet = plan_sheet()
    coordinate = f"F{sheet.rows['3.2.1 SUPERMERCADO']}"
    sheet.cells[coordinate] = Formula('=IF(1=1,"",1)', "")

    message = error_of(sheet)

    assert coordinate in message and "Excel" not in message


def test_a_row_out_of_the_subtotal_range_is_an_error():
    """Conta inserida depois da última do grupo: o SUM do Excel não a inclui."""
    sheet = plan_sheet()
    sheet.cells[f"B{sheet.rows['3.1.3 IPTU']}"] = 500

    assert f"B{sheet.rows['MORADIA']}" in error_of(sheet)


@pytest.mark.parametrize("amount", [1e10, 1e30, 9_999_999_999.5])
def test_amount_too_big_for_the_database(amount):
    groups = [("MORADIA", [Account("3.1.1 A", same(amount)), Account("3.1.2 B", same(1))])]

    assert "alto demais" in error_of(plan_sheet(groups))


@pytest.mark.parametrize("amount", [None, 0, 0.004])
def test_plan_without_any_value(amount):
    groups = [("MORADIA", [Account("3.1.1 A", same(amount))])]

    assert "nenhum valor" in error_of(plan_sheet(groups))


@pytest.mark.parametrize("year", [1999, 2099])
def test_year_out_of_range(year):
    assert "B2:M2" in error_of(plan_sheet(year=year))


@pytest.mark.parametrize(
    ("column", "value"),
    [
        ("D", datetime(2028, 3, 1)),  # outro ano
        ("D", datetime(2027, 4, 1)),  # mês repetido
        ("M", "dezembro"),
        ("M", None),
    ],
)
def test_header_must_be_january_to_december(column, value):
    sheet = plan_sheet()
    sheet.cells[f"{column}2"] = value

    assert "B2:M2" in error_of(sheet)


@pytest.mark.parametrize("coordinate", ["P2", "A{start}", "A{total}"])
def test_missing_landmarks(coordinate):
    sheet = plan_sheet()
    start = sheet.rows["MORADIA"] - 1
    sheet.cells[coordinate.format(start=start, total=sheet.rows["TOTAL"])] = "OUTRA COISA"

    error_of(sheet)


def test_missing_sheet():
    assert "ANUAL" in error_of(plan_sheet(), title="Plan1")


def zip_with(name: str, size: int) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(name, b"0" * size)
    return buffer.getvalue()


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b"date,title,amount\n",
        zip_with("qualquer.txt", 10),
        plan_sheet().to_bytes()[:3000],
        plan_sheet().to_bytes().replace(b"xl/workbook.xml", b"xl/workbook.xmo"),
    ],
)
def test_not_a_spreadsheet(content):
    with pytest.raises(AnnualPlanError, match="xlsx"):
        read_annual_plan(content)


def test_too_big_compressed_or_not(monkeypatch):
    with pytest.raises(AnnualPlanTooLargeError):
        read_annual_plan(b"0" * (annual_plan.MAX_FILE_BYTES + 1))
    # 1 MB de zeros comprime para ~1 KB: é o tamanho descompactado que conta.
    monkeypatch.setattr(annual_plan, "MAX_UNZIPPED_BYTES", 1024 * 1024 - 1)
    with pytest.raises(AnnualPlanTooLargeError):
        read_annual_plan(zip_with("bomba.txt", 1024 * 1024))


# --- O comando --------------------------------------------------------------------------------


def run_check(tmp_path, capsys, content: bytes) -> tuple[int, str]:
    path = tmp_path / "nome-secreto.xlsx"
    path.write_bytes(content)
    code = plan_check.main([str(path)])
    captured = capsys.readouterr()
    assert captured.err == ""
    return code, captured.out.strip()


def test_check_prints_only_ok(tmp_path, capsys, recwarn):
    assert run_check(tmp_path, capsys, plan_sheet().to_bytes()) == (0, "OK")
    assert len(recwarn) == 0


def test_check_prints_the_coordinate_and_nothing_else(tmp_path, capsys):
    sheet = plan_sheet()
    coordinate = f"C{sheet.rows['3.1.1 ALUGUEL']}"
    sheet.cells[coordinate] = -987.65

    code, output = run_check(tmp_path, capsys, sheet.to_bytes())

    assert code == 1 and coordinate in output
    assert not any(secret in output for secret in ("987", "ALUGUEL", "secreto"))


def test_check_never_shows_an_unexpected_error(tmp_path, capsys, monkeypatch):
    def explode(_content):
        raise ValueError("SEGREDO 987.65")

    monkeypatch.setattr(plan_check, "read_annual_plan", explode)

    code, output = run_check(tmp_path, capsys, b"x")

    assert code == 1 and "SEGREDO" not in output and "987" not in output


@pytest.mark.parametrize("arguments", [[], ["a", "b"], ["nao-existe-secreto.xlsx"]])
def test_check_with_bad_arguments(capsys, arguments):
    assert plan_check.main(arguments) == 1
    assert "secreto" not in capsys.readouterr().out


def test_columns_cover_the_twelve_months():
    assert len(MONTH_COLUMNS) == 12
