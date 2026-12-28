"""Metas: períodos, estados, vigência, realizado e API."""

from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.main import app
from app.models import Account, Category, Goal, Transaction
from app.seed import load_goals, seed_defaults
from app.services import goals as service
from app.services.clock import get_today

TODAY = date(2026, 12, 16)  # quarta-feira


def D(value: str) -> Decimal:
    return Decimal(value)


# --- Funções puras ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("spent", "expected"),
    [
        ("0.00", "ok"),
        ("79.99", "ok"),
        ("80.00", "warning"),
        ("100.00", "warning"),
        ("100.01", "over"),
    ],
)
def test_limit_status_boundaries(spent, expected):
    assert service.limit_status(D(spent), D("100.00")) == expected


def test_boundaries_do_not_depend_on_rounding():
    # 80% de 0,99 é 0,792: 0,79 ainda é ok.
    assert service.limit_status(D("0.79"), D("0.99")) == "ok"
    assert service.limit_status(D("0.80"), D("0.99")) == "warning"


@pytest.mark.parametrize(
    ("saved", "expected"), [("-5.00", "pending"), ("99.99", "pending"), ("100.00", "reached")]
)
def test_saving_status(saved, expected):
    assert service.saving_status(D(saved), D("100.00")) == expected


def test_percent_never_rounds_up_into_the_next_state():
    assert service.percent_of(D("79.99"), D("100.00")) == "79.9"
    assert service.percent_of(D("150.00"), D("100.00")) == "150.0"
    assert service.percent_of(D("-10.00"), D("100.00")) == "-10.0"


def test_calendar_weeks_go_from_monday_to_sunday():
    assert service.period_start(date(2026, 12, 13), "week") == date(2026, 12, 7)  # domingo
    assert service.period_start(date(2026, 12, 14), "week") == date(2026, 12, 14)  # segunda
    assert service.period_end(date(2026, 12, 28), "week") == date(2027, 1, 3)
    assert service.period_end(date(2027, 2, 1), "month") == date(2027, 2, 28)


@pytest.mark.parametrize(
    ("period", "month", "expected"),
    [
        ("month", (2026, 12), date(2026, 12, 1)),
        ("week", (2026, 12), date(2026, 12, 14)),  # mês corrente: a semana de hoje
        ("week", (2026, 11), date(2026, 11, 30)),  # passado: a última segunda do mês
        ("week", (2027, 1), date(2027, 1, 4)),  # futuro: a primeira segunda do mês
    ],
)
def test_reference_period_of_a_month(period, month, expected):
    assert service.reference_start(period, *month, TODAY) == expected


# --- Banco e API ------------------------------------------------------------------------------


@pytest.fixture
def categories(session: Session) -> dict[str, Category]:
    seed_defaults(session)
    return {c.name: c for c in session.scalars(select(Category))}


@pytest.fixture
def account(session: Session) -> Account:
    account = Account(name="Conta", type="checking", institution="nubank")
    session.add(account)
    session.commit()
    return account


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient):
    app.dependency_overrides[get_today] = lambda: TODAY


@pytest.fixture
def add(session: Session, account: Account, categories: dict[str, Category]):
    def _add(day: date, amount: str, category: str | None, bank_type: str | None = None):
        value = D(amount)
        kind = categories[category].kind if category else "expense"
        row = Transaction(
            account_id=account.id,
            category_id=categories[category].id if category else None,
            description="x",
            bank_type=bank_type,
            amount=value,
            date=day,
            effective_date=day,
            type="debit" if value < 0 else "credit",
            source="manual",
            exclude_from_reports=kind in ("transfer", "investment", "pending"),
            dedup_hash=str(len(session.scalars(select(Transaction)).all())),
        )
        session.add(row)
        session.commit()
        return row

    return _add


def create(client: TestClient, **body) -> dict:
    response = client.post("/goals", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def listing(client: TestClient, month: str = "2026-12") -> list[dict]:
    response = client.get("/goals", params={"month": month})
    assert response.status_code == 200, response.text
    return response.json()["goals"]


def test_category_limit_uses_net_spending(client, add, categories):
    delivery = str(categories["Delivery"].id)
    add(date(2026, 12, 2), "-90.00", "Delivery")
    add(date(2026, 12, 3), "10.00", "Delivery", "Reembolso recebido pelo Pix")
    add(date(2026, 12, 4), "-500.00", "Lazer")
    create(client, kind="category", period="month", category_id=delivery, amount="100.00")

    [goal] = listing(client)

    assert goal["category"]["name"] == "Delivery"
    assert goal["current"] == {
        "start": "2026-12-01",
        "end": "2026-12-31",
        "target": "100.00",
        "actual": "80.00",
        "remaining": "20.00",
        "percent": "80.0",
        "status": "warning",
        "closed": False,
    }
    assert goal["history"] == []  # a meta começou neste mês


def test_total_limit_counts_every_expense(client, add):
    add(date(2026, 12, 2), "-90.00", "Delivery")
    add(date(2026, 12, 3), "-30.00", None)
    add(date(2026, 12, 4), "-700.00", "Investimento")
    create(client, kind="total", period="month", amount="100.00")

    [goal] = listing(client)

    assert (goal["current"]["actual"], goal["current"]["status"]) == ("120.00", "over")
    assert goal["current"]["remaining"] == "-20.00"


def test_saving_is_applications_minus_withdrawals(client, add):
    add(date(2026, 12, 6), "-300.00", "Investimento")
    add(date(2026, 12, 7), "100.00", "Investimento")
    add(date(2026, 12, 8), "-50.00", "Delivery")
    create(client, kind="saving", period="month", amount="200.00")

    [goal] = listing(client)

    assert (goal["current"]["actual"], goal["current"]["status"]) == ("200.00", "reached")


def test_week_goes_from_monday_to_sunday_across_months(client, add, categories):
    for day, amount in [(29, "-1.00"), (30, "-10.00")]:
        add(date(2026, 11, day), amount, "Delivery")
    add(date(2026, 12, 6), "-20.00", "Delivery")
    add(date(2026, 12, 7), "-40.00", "Delivery")
    delivery = str(categories["Delivery"].id)
    create(
        client,
        kind="category",
        period="week",
        category_id=delivery,
        amount="100.00",
        starts_on="2026-11-25",
    )

    [goal] = listing(client, "2026-11")

    assert goal["current"]["start"] == "2026-11-30"
    assert goal["current"]["actual"] == "30.00"
    assert goal["current"]["closed"] is True
    assert [(p["start"], p["actual"]) for p in goal["history"]] == [("2026-11-23", "1.00")]


def test_changing_in_december_keeps_november(client, add):
    add(date(2026, 11, 5), "-90.00", "Delivery")
    goal = create(client, kind="total", period="month", amount="100.00", starts_on="2026-11-20")

    response = client.put(f"/goals/{goal['id']}", json={"amount": "500.00"})
    client.put(f"/goals/{goal['id']}", json={"amount": "600.00"})  # mesma vigência: substitui

    assert response.status_code == 200
    [november] = listing(client, "2026-11")
    [december] = listing(client)
    assert (november["current"]["target"], november["current"]["status"]) == ("100.00", "warning")
    assert december["current"]["target"] == "600.00"
    assert [p["target"] for p in december["history"]] == ["100.00"]
    assert listing(client, "2026-10")[0]["current"] is None  # antes de a meta existir


def test_history_only_has_finished_periods(client):
    create(client, kind="total", period="month", amount="100.00", starts_on="2026-11-01")

    [january] = listing(client, "2027-01")

    assert [p["start"] for p in january["history"]] == ["2026-11-01"]  # dezembro não acabou


def test_retroactive_correction_changes_the_past(client, add, categories, session):
    row = add(date(2026, 11, 5), "-90.00", "Lazer")
    delivery = str(categories["Delivery"].id)
    create(
        client,
        kind="category",
        period="month",
        category_id=delivery,
        amount="100.00",
        starts_on="2026-11-01",
    )
    assert listing(client, "2026-11")[0]["current"]["actual"] == "0.00"

    client.patch(f"/transactions/{row.id}/category", json={"category_id": delivery})

    assert listing(client, "2026-11")[0]["current"]["actual"] == "90.00"


def test_removing_keeps_history_and_allows_creating_again(client):
    goal = create(client, kind="total", period="month", amount="100.00", starts_on="2026-11-01")

    assert client.delete(f"/goals/{goal['id']}").status_code == 204

    [december] = listing(client)
    assert december["current"] is None
    assert december["ended"] is True
    assert [p["start"] for p in december["history"]] == ["2026-11-01"]
    assert create(client, kind="total", period="month", amount="70.00")["id"] == goal["id"]
    assert listing(client)[0]["current"]["target"] == "70.00"


def test_removing_a_goal_with_no_past_hides_it(client):
    goal = create(client, kind="saving", period="month", amount="100.00")
    client.delete(f"/goals/{goal['id']}")

    assert listing(client) == []


def test_concurrent_goal_creation_is_a_conflict(client, monkeypatch):
    find_goal = service.find_goal

    def find_then_insert(session, kind, period, category_id):
        # Outra sessão confirma a mesma meta entre a consulta e a gravação.
        found = find_goal(session, kind, period, category_id)
        monkeypatch.setattr(service, "find_goal", find_goal)
        with Session(session.get_bind()) as other:
            service.create_goal(
                other,
                kind=kind,
                period=period,
                category_id=category_id,
                amount=D("100.00"),
                starts_on=TODAY,
            )
        return found

    monkeypatch.setattr(service, "find_goal", find_then_insert)
    response = client.post("/goals", json={"kind": "total", "period": "month", "amount": "1.00"})

    assert response.status_code == 409
    [goal] = listing(client)
    assert goal["current"]["target"] == "100.00"


def test_duplicate_goal_is_a_conflict(client):
    create(client, kind="total", period="month", amount="100.00")

    response = client.post("/goals", json={"kind": "total", "period": "month", "amount": "1.00"})

    assert response.status_code == 409


@pytest.mark.parametrize(
    "body",
    [
        {"kind": "total", "period": "month", "amount": "0.00"},
        {"kind": "total", "period": "month", "amount": "-1.00"},
        {"kind": "total", "period": "month", "amount": "1.001"},
        {"kind": "total", "period": "week", "amount": "1.00"},
        {"kind": "saving", "period": "week", "amount": "1.00"},
        {"kind": "category", "period": "month", "amount": "1.00"},
    ],
)
def test_invalid_goals_are_refused(client, body):
    assert client.post("/goals", json=body).status_code == 422


def test_only_expense_categories_can_have_a_limit(client, categories):
    body = {"kind": "category", "period": "month", "amount": "1.00"}

    response = client.post("/goals", json=body | {"category_id": str(categories["Renda"].id)})

    assert response.status_code == 422


def test_unknown_goal_is_404(client):
    missing = "00000000-0000-4000-8000-000000000000"

    assert client.put(f"/goals/{missing}", json={"amount": "1.00"}).status_code == 404
    assert client.delete(f"/goals/{missing}").status_code == 404


# --- data/seed.json ---------------------------------------------------------------------------


def write_seed(tmp_path: Path, content: str) -> Path:
    path = tmp_path / "seed.json"
    path.write_text(content, encoding="utf-8")
    return path


def test_missing_file_or_key_means_no_goals(tmp_path):
    assert load_goals(tmp_path / "nope.json") == []
    assert load_goals(write_seed(tmp_path, '{"known_people": []}')) == []


def test_seed_creates_goals_once_and_respects_edits(session, client, tmp_path):
    path = write_seed(
        tmp_path,
        '{"goals": [{"kind": "category", "category": "Delivery", "period": "week",'
        ' "amount": "50.00"}, {"kind": "total", "amount": "900.00"},'
        ' {"kind": "saving", "amount": "100.00"}]}',
    )
    seed_defaults(session, goals=load_goals(path), today=TODAY)
    total = next(g for g in listing(client) if g["kind"] == "total")
    client.delete(f"/goals/{total['id']}")

    seed_defaults(session, goals=load_goals(path), today=date(2027, 1, 10))

    assert len(session.scalars(select(Goal)).all()) == 3
    assert sorted(g["kind"] for g in listing(client)) == ["category", "saving"]


@pytest.mark.parametrize(
    "content",
    [
        '{"goals": {}}',
        '{"goals": [{"kind": "total", "amount": 900.0}]}',
        '{"goals": [{"kind": "total", "amount": "-1"}]}',
        '{"goals": [{"kind": "other", "amount": "1.00"}]}',
        '{"goals": [{"kind": "category", "amount": "1.00"}]}',
    ],
)
def test_invalid_seed_goals_fail_loudly(tmp_path, content):
    with pytest.raises(ValueError, match="seed.json"):
        load_goals(write_seed(tmp_path, content))


def test_seed_goal_with_a_category_that_is_not_an_expense_fails(session, tmp_path):
    path = write_seed(
        tmp_path, '{"goals": [{"kind": "category", "category": "Renda", "amount": "1.00"}]}'
    )

    with pytest.raises(ValueError, match="categoria"):
        seed_defaults(session, goals=load_goals(path), today=TODAY)


def test_bill_payment_recategorized_as_investment_is_not_a_saving(client, add):
    add(date(2026, 12, 6), "-300.00", "Investimento", "Aplicação RDB")
    add(date(2026, 12, 7), "100.00", "Investimento", "Resgate RDB")
    add(date(2026, 12, 8), "-900.00", "Investimento", "Pagamento de fatura")
    create(client, kind="saving", period="month", amount="500.00")

    [goal] = listing(client)

    assert goal["current"]["actual"] == "200.00"
