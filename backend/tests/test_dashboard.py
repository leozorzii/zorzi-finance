import csv
import io
import uuid
from datetime import date
from decimal import Decimal

import pytest

from app.main import app
from app.models import Account, Category, Transaction
from app.services.dashboard import local_today


@pytest.fixture
def spend(session):
    app.dependency_overrides[local_today] = lambda: date(2025, 1, 1)

    def add(day, amount, bank="nubank", kind=None, excluded=False, cash=None):
        account = Account(name="Teste", institution=bank, type="checking")
        category = Category(name=str(uuid.uuid4()), kind=kind, color="tag-4") if kind else None
        session.add(account)
        if category:
            session.add(category)
        session.flush()
        session.add(
            Transaction(
                account_id=account.id,
                category_id=category.id if category else None,
                description="=1+1",
                amount=Decimal(amount),
                type="debit" if amount.startswith("-") else "credit",
                date=date.fromisoformat(day),
                effective_date=date.fromisoformat(cash or day),
                source="manual",
                exclude_from_reports=excluded,
                dedup_hash=str(uuid.uuid4()),
            )
        )
        session.commit()

    yield add
    app.dependency_overrides.pop(local_today, None)


def test_first_day_and_previous_year(client, spend):
    spend("2024-12-01", "-0.10")
    spend("2024-12-31", "-9.00")
    spend("2025-01-01", "-0.10", "other")
    spend("2025-01-01", "-0.20", "inter", "expense")
    spend("2025-01-02", "-1.00")
    spend("2025-01-01", "1.00")
    spend("2025-01-01", "-3.00", kind="transfer")
    spend("2025-01-01", "-4.00", excluded=True)
    data = client.get("/dashboard?month=2025-01").json()
    assert data["month_spending"] == {
        "total": "0.30",
        "average_per_day": "0.30",
        "daily_cumulative": ["0.30"],
        "delta_pct": "200.00",
    }
    assert data["seasonality"]["years"][0]["months"] == ["0.30"] + [None] * 11
    assert [p["total"] for p in data["categories"]["periods"]] == ["0.30", "9.30", "0.30"]
    assert data["categories"]["by_bank"][-1]["month"] == "0.10"
    assert (
        client.get("/dashboard?month=2025-01&bank=inter").json()["month_spending"]["total"]
        == "0.20"
    )


def test_leap_month_and_cash(client, spend):
    spend("2024-02-29", "-10.01", cash="2024-03-10")
    spend("2024-02-29", "-0.09")
    data = client.get("/dashboard?month=2024-02").json()
    assert data["period"]["today"] == 29
    assert data["month_spending"]["daily_cumulative"] == ["0.00"] * 28 + ["10.10"]
    assert data["month_spending"]["delta_pct"] is None
    assert data["month_spending"]["average_per_day"] == "0.35"
    cash = client.get("/dashboard?month=2024-03&basis=effective_date").json()
    assert cash["month_spending"]["total"] == "10.01"
    assert cash["categories"]["periods"][0]["previous_total"] == "0.09"


def test_empty_and_invalid(client, spend):
    assert (
        client.get("/dashboard?month=2023-02").json()["month_spending"]["daily_cumulative"]
        == ["0.00"] * 28
    )
    for query in [
        "month=2025-13",
        "month=2025-02",
        "month=2024-01&bank=bad",
        "month=2024-01&basis=x",
    ]:
        assert client.get("/dashboard?" + query).status_code == 422


def test_monthly_csv_is_literal_and_matches_cash_filter(client, spend):
    spend("2024-02-01", "-10.20", cash="2024-03-02")
    spend("2024-03-01", "-1.99", "other")
    spend("2024-03-01", "-5.00", excluded=True)
    r = client.get("/reports/monthly.csv?month=2024-03&bank=nubank&basis=effective_date")
    assert r.status_code == 200
    assert "attachment" in r.headers["content-disposition"]
    rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig")), delimiter=";"))
    assert len(rows) == 1
    assert rows[0]["Descrição"] == "'=1+1"
    assert rows[0]["Gasto (R$)"] == "10,20"
    assert rows[0]["Caixa"] == "02/03/2024"
