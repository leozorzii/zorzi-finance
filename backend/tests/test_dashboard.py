"""GET /dashboard conferido contra valores calculados à mão (nunca pelo próprio serviço)."""

import csv
import io
import uuid
from collections.abc import Callable, Iterator
from datetime import UTC, date, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.models import Account, Category, Transaction
from app.services.clock import get_today, today_in_sao_paulo

Add = Callable[..., Transaction]


@pytest.fixture
def world(session: Session) -> dict[str, uuid.UUID]:
    """Três contas (Nubank, Inter e outra instituição) e uma categoria de cada tipo."""
    rows = {
        "nubank": Account(
            name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
        ),
        "inter": Account(name="Inter", type="checking", institution="inter"),
        "other": Account(name="Carteira", type="checking", institution="other"),
        "food": Category(name="Alimentação", kind="expense", color="tag-3"),
        "fun": Category(name="Lazer", kind="expense", color="tag-5"),
        "income": Category(name="Renda", kind="income", color="tag-2"),
        "transfer": Category(name="Repasse", kind="transfer", color="tag-8"),
    }
    session.add_all(rows.values())
    session.commit()
    return {key: row.id for key, row in rows.items()}


@pytest.fixture
def add(session: Session, world: dict[str, uuid.UUID]) -> Add:
    def _add(
        day: str,
        amount: str,
        category: str | None = "food",
        account: str = "nubank",
        *,
        effective: str | None = None,
        excluded: bool = False,
    ) -> Transaction:
        value = Decimal(amount)
        transaction = Transaction(
            account_id=world[account],
            category_id=world[category] if category else None,
            description="LOJA FICTICIA",
            amount=value,
            date=date.fromisoformat(day),
            effective_date=date.fromisoformat(effective or day),
            type="debit" if value < 0 else "credit",
            source="csv",
            exclude_from_reports=excluded,
            dedup_hash=uuid.uuid4().hex,
        )
        session.add(transaction)
        session.commit()
        return transaction

    return _add


@pytest.fixture
def set_today() -> Iterator[Callable[[str], None]]:
    def _set(day: str) -> None:
        app.dependency_overrides[get_today] = lambda: date.fromisoformat(day)

    yield _set
    app.dependency_overrides.pop(get_today, None)


def dashboard(client: TestClient, **params: str) -> dict:
    response = client.get("/dashboard", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def period(body: dict, key: str) -> dict:
    return next(p for p in body["categories"]["periods"] if p["key"] == key)


# --- O que conta como gasto -------------------------------------------------------------------


def test_only_real_spending_counts(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-11-15")
    add("2026-11-02", "-10.00")
    add("2026-11-02", "-0.35", category=None)  # sem categoria também é gasto
    add("2026-11-03", "2000.00", "income", "inter")  # entrada
    add("2026-11-03", "15.00")  # estorno: entrada, não abate
    add("2026-11-04", "-500.00", "transfer", "inter", excluded=True)
    add("2026-11-05", "-99.00", "food", excluded=True)  # fora dos relatórios por qualquer motivo
    add("2026-11-06", "-7.00", "income", "inter")  # saída numa categoria que não é de gasto

    body = dashboard(client, bank="all", month="2026-11")

    assert body["month_spending"]["total"] == "10.35"
    assert {i["name"]: i["values"]["month"] for i in body["categories"]["items"]} == {
        "Alimentação": "10.00",
        "Sem categoria": "0.35",
    }
    assert body["seasonality"]["years"][0]["transaction_count"] == 2


def test_partial_month_goes_up_to_today_and_compares_with_the_same_days(
    client: TestClient, add: Add, set_today
) -> None:
    set_today("2026-11-04")
    add("2026-11-01", "-10.00")
    add("2026-11-03", "-20.50")
    add("2026-11-04", "-0.01")
    add("2026-10-04", "-20.00")
    add("2026-10-05", "-1000.00")  # depois do dia 4: fora da comparação

    body = dashboard(client, month="2026-11")

    assert body["period"] == {
        "year": 2026,
        "month": 11,
        "days_in_month": 30,
        "today": 4,
        "is_partial": True,
    }
    spending = body["month_spending"]
    assert spending["daily_cumulative"] == ["10.00", "10.00", "30.50", "30.51"]
    assert spending["total"] == "30.51"
    assert spending["average_per_day"] == "7.63"  # 30,51 / 4 = 7,6275
    assert spending["delta_pct"] == "52.6"  # (30,51 - 20) / 20 = 52,55%
    [series] = [s for s in body["banks_by_day"]["series"] if s["bank"] == "nubank"]
    assert series["current"] == ["10.00", "0.00", "20.50", "0.01"]
    october, september = series["previous"]
    assert (len(october), len(september)) == (31, 30)  # meses anteriores vêm inteiros
    assert (october[3], october[4]) == ("20.00", "1000.00")


def test_past_month_is_considered_whole(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-11-04")
    add("2026-10-31", "-31.00")
    add("2026-09-30", "-62.00")

    body = dashboard(client, month="2026-10")

    assert (body["period"]["today"], body["period"]["is_partial"]) == (31, False)
    assert len(body["month_spending"]["daily_cumulative"]) == 31
    assert body["month_spending"]["total"] == "31.00"
    assert body["month_spending"]["average_per_day"] == "1.00"
    assert body["month_spending"]["delta_pct"] == "-50.0"  # setembro inteiro, inclusive o dia 30
    # Média por dia: 31/31 = 1,00 contra 62/30 = 2,07 (queda de 51,6%).
    assert body["banks_by_day"]["delta_pct"] == "-51.6"


def test_empty_month(client: TestClient, world: dict, set_today) -> None:
    set_today("2026-11-04")

    body = dashboard(client, month="2026-11")

    assert body["month_spending"] == {
        "gross": "0.00",
        "refunds": "0.00",
        "total": "0.00",
        "average_per_day": "0.00",
        "delta_pct": None,
        "daily_cumulative": ["0.00"] * 4,
    }
    assert body["categories"]["items"] == []
    [year] = body["seasonality"]["years"]
    assert year["months"] == [None] * 12
    assert (year["total"], year["monthly_average"]) == ("0.00", "0.00")


def test_zero_base_has_no_percentage(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-11-10")
    add("2026-11-08", "-10.00")

    body = dashboard(client, month="2026-11")

    assert body["month_spending"]["delta_pct"] is None
    assert body["banks_by_day"]["delta_pct"] is None
    assert all(p["delta_pct"] is None for p in body["categories"]["periods"])
    [year] = body["seasonality"]["years"]
    assert (year["total_delta_pct"], year["previous_total"]) == (None, None)


# --- Bordas do calendário ---------------------------------------------------------------------


def test_first_day_of_the_month_and_of_the_year(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-01-01")
    add("2026-01-01", "-5.00")
    add("2025-12-31", "-3.00")
    add("2025-12-01", "-4.00")
    add("2025-01-01", "-2.00")

    body = dashboard(client, month="2026-01")

    assert body["month_spending"]["daily_cumulative"] == ["5.00"]
    assert body["month_spending"]["delta_pct"] == "25.0"  # 5 contra 4 (1º de dezembro)
    assert period(body, "week")["total"] == "8.00"  # 26/12 a 01/01 atravessa a virada
    assert period(body, "year") == {
        "key": "year",
        "total": "5.00",
        "previous_total": "2.00",  # só 1º de janeiro de 2025
        "delta_pct": "150.0",
    }


def test_february_and_leap_years(client: TestClient, add: Add, set_today) -> None:
    add("2024-02-29", "-29.00")
    add("2024-01-30", "-1.00")
    add("2023-02-28", "-10.00")

    set_today("2024-02-29")
    body = dashboard(client, month="2024-02")
    assert (body["period"]["days_in_month"], body["period"]["today"]) == (29, 29)
    # Hoje é o último dia: o mês fechou, então compara com janeiro inteiro (inclui o dia 30).
    assert body["month_spending"]["delta_pct"] == "2800.0"
    assert period(body, "year")["previous_total"] == "10.00"  # 29/02 de 2023 não existe: vira 28

    set_today("2026-05-10")
    assert dashboard(client, month="2023-02")["period"]["days_in_month"] == 28


def test_day_31_compares_with_a_shorter_month(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-03-30")
    add("2026-03-30", "-10.00")
    add("2026-02-28", "-8.00")

    assert dashboard(client, month="2026-03")["month_spending"]["delta_pct"] == "25.0"


def test_week_is_the_last_seven_days(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-11-10")
    add("2026-11-10", "-1.00")
    add("2026-11-04", "-2.00")  # primeiro dos 7 dias
    add("2026-11-03", "-4.00")  # último dos 7 anteriores
    add("2026-10-28", "-8.00")  # primeiro dos 7 anteriores
    add("2026-10-27", "-16.00")

    week = period(dashboard(client, month="2026-11"), "week")

    assert (week["total"], week["previous_total"], week["delta_pct"]) == ("3.00", "12.00", "-75.0")


def test_seasonality_years(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-03-10")
    add("2025-02-05", "-100.00")
    add("2025-03-20", "-50.00")  # depois do dia 10: fora da comparação com 2026
    add("2025-12-05", "-30.00")
    add("2026-01-05", "-60.00")
    add("2026-03-05", "-60.00")

    this_year, last_year = dashboard(client, month="2026-03")["seasonality"]["years"]

    assert this_year["year"] == 2026
    assert this_year["months"] == ["60.00", "0.00", "60.00"] + [None] * 9
    assert this_year["total"] == "120.00"
    assert this_year["monthly_average"] == "40.00"
    assert this_year["previous_total"] == "100.00"
    assert this_year["total_delta_pct"] == "20.0"
    assert last_year["year"] == 2025
    # Janeiro de 2025 é anterior ao primeiro gasto registrado: sem dados, não zero.
    assert last_year["months"][:4] == [None, "100.00", "50.00", "0.00"]
    assert last_year["total"] == "180.00"
    assert last_year["previous_total"] is None


# --- Cartões e contas -------------------------------------------------------------------------


def test_other_accounts_are_part_of_the_total(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-11-10")
    add("2026-11-02", "-1.10", account="nubank")
    add("2026-11-02", "-2.20", account="inter")
    add("2026-11-02", "-4.40", account="other")

    everything = dashboard(client, bank="all", month="2026-11")

    assert everything["month_spending"]["total"] == "7.70"
    assert [s["bank"] for s in everything["banks_by_day"]["series"]] == ["nubank", "inter", "other"]
    assert {r["bank"]: r["month"] for r in everything["categories"]["by_bank"]} == {
        "nubank": "1.10",
        "inter": "2.20",
        "other": "4.40",
    }
    assert [r["total"] for r in everything["seasonality"]["years"][0]["by_bank"]] == [
        "1.10",
        "2.20",
        "4.40",
    ]
    only_inter = dashboard(client, bank="inter", month="2026-11")
    assert only_inter["month_spending"]["total"] == "2.20"
    assert [s["bank"] for s in only_inter["banks_by_day"]["series"]] == ["inter"]


def test_each_category_is_its_own_group_with_the_category_color(
    client: TestClient, add: Add, world: dict, set_today
) -> None:
    set_today("2026-11-10")
    add("2026-11-02", "-1.00", "food")
    add("2026-11-02", "-2.00", "fun")
    add("2026-11-02", "-3.00", None)

    categories = dashboard(client, month="2026-11")["categories"]

    assert categories["groups"] == [
        {"id": "uncategorized", "name": "Sem categoria", "color": "neutral"},
        {"id": str(world["fun"]), "name": "Lazer", "color": "tag-5"},
        {"id": str(world["food"]), "name": "Alimentação", "color": "tag-3"},
    ]
    assert [i["group_id"] for i in categories["items"]] == [g["id"] for g in categories["groups"]]


# --- Data da compra x data de caixa -----------------------------------------------------------


def test_purchase_date_versus_cash_date(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-11-05")
    add("2026-10-20", "-100.00", effective="2026-11-10")  # vence ainda neste mês
    add("2026-11-04", "-7.00", effective="2026-12-10")

    purchase = dashboard(client, month="2026-11")
    cash = dashboard(client, month="2026-11", basis="effective_date")

    assert (purchase["basis"], purchase["month_spending"]["total"]) == ("date", "7.00")
    assert (cash["basis"], cash["month_spending"]["total"]) == ("effective_date", "100.00")
    # Na data de caixa o mês vale inteiro: a fatura que vence dia 10 já é conhecida no dia 5.
    assert (cash["period"]["today"], cash["period"]["is_partial"]) == (30, False)
    assert dashboard(client, month="2026-12", basis="effective_date")["month_spending"][
        "total"
    ] == ("7.00")


# --- Somas exatas -----------------------------------------------------------------------------


def test_sums_are_exact_to_the_cent(
    client: TestClient, session: Session, world: dict, set_today
) -> None:
    """300 x 0,07 + 300 x 1,10 + o maior valor aceito pela coluna."""
    set_today("2026-11-30")
    amounts = ["-0.07"] * 300 + ["-1.10"] * 300 + ["-9999999999.99"]
    session.add_all(
        Transaction(
            account_id=world["inter"],
            category_id=world["food"],
            description="X",
            amount=Decimal(amount),
            date=date(2026, 11, 1 + i % 30),
            effective_date=date(2026, 11, 1 + i % 30),
            type="debit",
            source="csv",
            dedup_hash=str(i),
        )
        for i, amount in enumerate(amounts)
    )
    session.commit()

    body = dashboard(client, bank="inter", month="2026-11")

    assert body["month_spending"]["total"] == "10000000350.99"  # 21 + 330 + 9.999.999.999,99
    assert body["month_spending"]["daily_cumulative"][-1] == "10000000350.99"
    assert body["categories"]["items"][0]["values"]["year"] == "10000000350.99"


# --- Entrada ----------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "params",
    [
        {"month": "2026-13"},
        {"month": "2026-1"},
        {"month": "0000-01"},
        {"bank": "other"},
        {"basis": "created_at"},
    ],
)
def test_invalid_parameters_are_rejected(client: TestClient, params: dict[str, str]) -> None:
    assert client.get("/dashboard", params=params).status_code == 422


def test_month_defaults_to_the_current_one(client: TestClient, world: dict, set_today) -> None:
    set_today("2026-02-14")

    assert dashboard(client)["period"]["month"] == 2


def test_today_uses_the_sao_paulo_timezone() -> None:
    # 02h30 UTC de 1º de março ainda é 23h30 de 28 de fevereiro em São Paulo.
    assert today_in_sao_paulo(datetime(2026, 3, 1, 2, 30, tzinfo=UTC)) == date(2026, 2, 28)
    assert today_in_sao_paulo(datetime(2026, 3, 1, 3, 0, tzinfo=UTC)) == date(2026, 3, 1)


# --- Relatório mensal em CSV ------------------------------------------------------------------


def report(client: TestClient, **params: str) -> list[dict[str, str]]:
    response = client.get("/reports/monthly.csv", params=params)
    assert response.status_code == 200, response.text
    text = response.content.decode("utf-8-sig")  # com BOM, para o Excel ler os acentos
    return list(csv.DictReader(io.StringIO(text), delimiter=";"))


def total(rows: list[dict[str, str]]) -> Decimal:
    return sum((Decimal(row["Gasto (R$)"].replace(",", ".")) for row in rows), Decimal("0.00"))


@pytest.mark.parametrize("basis", ["date", "effective_date"])
@pytest.mark.parametrize("bank", ["all", "nubank", "inter"])
def test_report_adds_up_to_the_dashboard_total(
    client: TestClient, add: Add, set_today, bank: str, basis: str
) -> None:
    set_today("2026-03-15")
    add("2026-03-02", "-10.10", effective="2026-04-10")
    add("2026-03-15", "-0.20", account="inter")
    add("2026-02-20", "-5.00", effective="2026-03-10")  # no caixa de março
    add("2026-03-20", "-7.00", effective="2026-03-25")  # depois de hoje
    add("2026-03-03", "-1.00", category=None, account="other")
    add("2026-03-04", "-100.00", excluded=True)
    add("2026-03-05", "-200.00", category="transfer")
    add("2026-03-06", "900.00", category="income")

    params = {"month": "2026-03", "bank": bank, "basis": basis}
    body = dashboard(client, **params)

    assert total(report(client, **params)) == Decimal(body["month_spending"]["total"])


def test_report_has_readable_columns_and_values(client: TestClient, add: Add, set_today) -> None:
    set_today("2026-03-31")
    add("2026-03-02", "-1234.50", effective="2026-04-10")

    response = client.get("/reports/monthly.csv", params={"month": "2026-03"})

    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["cache-control"] == "no-store"
    assert 'filename="gastos-2026-03-all-compra.csv"' in response.headers["content-disposition"]
    assert report(client, month="2026-03") == [
        {
            "Compra": "02/03/2026",
            "Caixa": "10/04/2026",
            "Conta": "Cartão",
            "Descrição": "LOJA FICTICIA",
            "Categoria": "Alimentação",
            "Gasto (R$)": "1234,50",
        }
    ]


@pytest.mark.parametrize("start", ["=", "+", "-", "@", "  =", "\t+", "\r\n-", "\n@", "＝"])
def test_report_never_lets_a_spreadsheet_run_bank_text_as_a_formula(
    client: TestClient, session: Session, add: Add, set_today, start: str
) -> None:
    set_today("2026-03-31")
    hostile = f"{start}HYPERLINK(1)"
    transaction = add("2026-03-02", "-1.00")
    transaction.description = hostile
    session.get_one(Account, transaction.account_id).name = hostile
    session.get_one(Category, transaction.category_id).name = hostile
    session.commit()

    [row] = report(client, month="2026-03")

    for column in ("Conta", "Descrição", "Categoria"):
        assert row[column] == "'" + hostile.strip(), column


def test_report_names_a_row_without_description_by_its_bank_type(
    client: TestClient, session: Session, add: Add, set_today
) -> None:
    set_today("2026-03-31")
    transaction = add("2026-03-02", "-1.00", category=None)
    transaction.description, transaction.bank_type = "", "Compra no débito"
    session.commit()

    [row] = report(client, month="2026-03")

    assert (row["Descrição"], row["Categoria"]) == ("Compra no débito", "Sem categoria")
