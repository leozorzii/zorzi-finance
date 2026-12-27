"""Reembolsos abatem o gasto da mesma categoria, no mês em que o dinheiro voltou."""

# As fixtures de test_dashboard são importadas e reaparecem como parâmetros dos testes.
# ruff: noqa: F401, F811

import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.seed import seed_defaults
from app.services.dashboard import DailySpending, apply_refunds
from tests.test_dashboard import add, dashboard, report, set_today, total, world
from tests.test_default_rules import categorize

REFUND = "Reembolso recebido pelo Pix"


def row(day: str, amount: str, bank: str = "nubank", category: str = "food") -> DailySpending:
    return DailySpending(date.fromisoformat(day), category, bank, Decimal(amount), 1)


def amounts(rows) -> list[str]:
    return [str(r.amount) for r in rows]


# --- A regra, sem banco -----------------------------------------------------------------------


def test_refund_takes_from_the_latest_purchase_before_it_then_from_later_ones() -> None:
    spending = [row("2026-11-01", "10.00"), row("2026-11-05", "20.00"), row("2026-11-20", "30.00")]

    net = apply_refunds(spending, [row("2026-11-10", "35.00")])

    assert amounts(net) == ["0.00", "0.00", "25.00"]
    assert [str(r.refunded) for r in net] == ["10.00", "20.00", "5.00"]


def test_refund_never_goes_below_zero_nor_crosses_month_category_or_bank() -> None:
    spending = [
        row("2026-10-31", "10.00"),
        row("2026-11-02", "10.00"),
        row("2026-11-02", "10.00", bank="inter"),
        row("2026-11-02", "10.00", category="fun"),
    ]

    net = apply_refunds(spending, [row("2026-11-03", "99.00")])

    assert amounts(net) == ["10.00", "0.00", "10.00", "10.00"]


# --- Painel -----------------------------------------------------------------------------------


def test_only_bank_refunds_in_an_expense_category_count(
    client: TestClient,
    add,
    set_today,
) -> None:
    set_today("2026-11-15")
    add("2026-11-02", "-100.00")
    add("2026-11-02", "-8.00", category=None)

    def credit(amount: str, bank_type: str | None, category: str | None = "food", **kw):
        add("2026-11-03", amount, category, "inter", **kw).bank_type = bank_type

    add("2026-11-02", "-50.00", account="inter")
    credit("1.00", "Transferência recebida pelo Pix")  # Pix comum
    credit("2.00", None)  # crédito sem tipo (estorno na fatura do cartão)
    credit("3.00", REFUND, "income")
    credit("4.00", REFUND, None)  # sem categoria não abate nem o gasto sem categoria
    credit("5.00", REFUND, excluded=True)
    credit("6.00", REFUND)

    spending = dashboard(client, month="2026-11")["month_spending"]

    assert (spending["gross"], spending["refunds"], spending["total"]) == (
        "158.00",
        "6.00",
        "152.00",
    )


def test_refund_counts_in_the_month_the_money_came_back(
    client: TestClient,
    add,
    set_today,
) -> None:
    set_today("2026-11-30")
    add("2026-10-20", "-40.00")
    add("2026-11-02", "-100.00")
    add("2026-11-03", "40.00").bank_type = REFUND

    assert dashboard(client, month="2026-10")["month_spending"]["total"] == "40.00"
    assert dashboard(client, month="2026-11")["month_spending"]["total"] == "60.00"


@pytest.mark.parametrize("basis", ["date", "effective_date"])
@pytest.mark.parametrize("bank", ["all", "nubank", "inter"])
def test_every_total_agrees_even_with_a_refund_larger_than_the_spending(
    client: TestClient,
    add,
    set_today,
    bank: str,
    basis: str,
) -> None:
    set_today("2026-11-30")
    add("2026-11-02", "-10.00", account="nubank")
    add("2026-11-05", "-30.00", account="inter")
    add("2026-11-05", "-7.00", "fun", "inter")
    add("2026-11-04", "25.00", account="nubank").bank_type = REFUND  # sobram 15,00 sem uso
    add("2026-11-08", "12.50", account="inter").bank_type = REFUND

    params = {"month": "2026-11", "bank": bank, "basis": basis}
    body = dashboard(client, **params)

    expected = {"all": "24.50", "nubank": "0.00", "inter": "24.50"}[bank]
    spending = body["month_spending"]
    assert spending["total"] == expected
    assert spending["daily_cumulative"][-1] == expected
    assert Decimal(spending["gross"]) - Decimal(spending["refunds"]) == Decimal(expected)
    assert total(report(client, **params)) == Decimal(expected)
    categories = body["categories"]
    assert sum(Decimal(i["values"]["month"]) for i in categories["items"]) == Decimal(expected)
    assert sum(Decimal(b["month"]) for b in categories["by_bank"]) == Decimal(expected)
    daily = [v for s in body["banks_by_day"]["series"] for v in s["current"]]
    assert sum(map(Decimal, daily)) == Decimal(expected)
    assert all(not v.startswith("-") for v in daily)


def test_half_cent_refund_matches_the_dashboard_in_csv(client, session, add, set_today):
    set_today("2026-11-30")
    add("2026-11-02", "-10.00", account="inter")
    add("2026-11-03", "0.125", account="inter").bank_type = REFUND
    session.commit()
    session.expire_all()

    spending = dashboard(client, month="2026-11")["month_spending"]
    assert total(report(client, month="2026-11")) == Decimal(spending["total"]) == Decimal("9.87")


def test_fully_refunded_month_keeps_the_category_and_the_report(
    client: TestClient,
    add,
    set_today,
) -> None:
    set_today("2026-11-30")
    add("2026-11-02", "-10.00")
    add("2026-11-03", "10.00").bank_type = REFUND

    body = dashboard(client, month="2026-11")

    [item] = body["categories"]["items"]
    assert (item["values"]["month"], item["month_gross"], item["month_refunds"]) == (
        "0.00",
        "10.00",
        "10.00",
    )
    assert body["seasonality"]["years"][0]["transaction_count"] == 1
    assert [r["Gasto (R$)"] for r in report(client, month="2026-11")] == ["10,00", "-10,00"]


def test_report_shows_only_the_part_of_each_refund_that_was_used(
    client: TestClient,
    add,
    set_today,
) -> None:
    set_today("2026-11-30")
    add("2026-11-02", "-10.00")
    add("2026-11-03", "8.00").bank_type = REFUND
    add("2026-11-04", "8.00").bank_type = REFUND
    add("2026-11-05", "8.00").bank_type = REFUND

    values = [r["Gasto (R$)"] for r in report(client, month="2026-11")]

    assert values == ["10,00", "-8,00", "-2,00", "0,00"]


def test_changing_the_category_of_a_refund_makes_it_count(
    client: TestClient,
    add,
    world: dict[str, uuid.UUID],
    set_today,
) -> None:
    set_today("2026-11-30")
    add("2026-11-02", "-10.00")
    refund = add("2026-11-03", "4.00", "income", "inter", excluded=False)
    refund.bank_type = REFUND
    add("2026-11-02", "-10.00", account="inter")
    assert dashboard(client, month="2026-11")["month_spending"]["total"] == "20.00"

    response = client.patch(
        f"/transactions/{refund.id}/category", json={"category_id": str(world["food"])}
    )

    assert response.status_code == 200, response.text
    assert dashboard(client, month="2026-11")["month_spending"]["total"] == "16.00"


def test_refund_without_a_matching_rule_stays_as_income(session: Session) -> None:
    seed_defaults(session)

    assert categorize(session, "FULANO DE TAL - •••.111.111-•• - BCO", "30.00", REFUND) == "Renda"
