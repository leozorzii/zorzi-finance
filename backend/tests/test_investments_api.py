"""API das caixinhas: cadastro, vínculo confirmado, resgate e atualização das taxas, sem rede."""

import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.models import (
    Account,
    CdiCoverage,
    CdiRate,
    InvestmentMovement,
    Transaction,
)
from app.routers.investments import get_fetcher
from app.services import cdi_rates
from app.services.cdi_rates import RatesUnavailable
from app.services.clock import get_today

TODAY = date(2026, 3, 12)


@pytest.fixture(autouse=True)
def fixed_day():
    cdi_rates.forget_attempts()
    app.dependency_overrides[get_today] = lambda: TODAY


def store_rates(session: Session, start: date = date(2026, 3, 2)) -> None:
    """1% em 02/03 e nada depois: a conta fica fácil de conferir."""
    session.add(CdiRate(series=12, date=start, value=Decimal("1")))
    session.add(CdiRate(series=4389, date=start, value=Decimal("13.65")))
    session.add(CdiCoverage(series=12, covered_from=start))
    session.commit()


def rdb(session: Session, amount: str, day: date, account_type: str = "checking") -> Transaction:
    account = Account(name="Conta", type=account_type, institution="nubank")
    if account_type == "credit_card":
        account.closing_day, account.due_day = 1, 8
    session.add(account)
    session.flush()
    value = Decimal(amount)
    transaction = Transaction(
        account_id=account.id,
        description="",
        bank_type="Aplicação RDB" if value < 0 else "Resgate RDB",
        amount=value,
        date=day,
        effective_date=day,
        type="debit" if value < 0 else "credit",
        source="csv",
        dedup_hash=f"{account.id}{day}{amount}",
    )
    session.add(transaction)
    session.commit()
    return transaction


def create(client: TestClient, name: str = "Reserva", percent: str = "100") -> str:
    response = client.post("/investments", json={"name": name, "cdi_percent": percent})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def move(client: TestClient, box: str, **body):
    return client.post(f"/investments/{box}/movements", json=body)


def overview(client: TestClient) -> dict:
    return client.get("/investments").json()


def test_empty_screen(client: TestClient):
    data = overview(client)
    assert (data["items"], data["pending"], data["totals"]["net"]) == ([], [], "0.00")
    assert data["rates"] == {"last_date": None, "annual_rate": None, "annual_rate_date": None}


def test_gross_and_net_per_lot_and_in_total(client: TestClient, session: Session):
    store_rates(session)
    box = create(client)
    assert (
        move(client, box, kind="contribution", date="2026-03-02", amount="1000.00").status_code
        == 201
    )

    data = overview(client)
    item = data["items"][0]
    values = ("principal", "gross", "earnings", "iof", "income_tax", "net")
    expected = ["1000.00", "1010.00", "10.00", "6.60", "0.77", "1002.63"]
    assert [item[key] for key in values] == expected
    assert [data["totals"][key] for key in values] == expected
    assert item["lots"][0] | {} == {
        "date": "2026-03-02",
        "days": 10,
        "principal": "1000.00",
        "gross": "1010.00",
        "iof": "6.60",
        "income_tax": "0.77",
        "income_tax_percent": "22.5",
        "net": "1002.63",
    }
    assert item["missing_rates"] is False
    assert data["rates"] == {
        "last_date": "2026-03-02",
        "annual_rate": "13.65",
        "annual_rate_date": "2026-03-02",
    }


def test_without_rates_the_value_is_flagged_instead_of_looking_real(client: TestClient):
    box = create(client)
    move(client, box, kind="contribution", date="2026-03-02", amount="1000.00")
    item = overview(client)["items"][0]
    assert (item["gross"], item["missing_rates"]) == ("1000.00", True)


def test_rates_ending_before_the_contribution_are_flagged(client: TestClient, session: Session):
    store_rates(session, date(2025, 9, 1))
    box = create(client)
    move(client, box, kind="contribution", date="2025-12-01", amount="1000.00")

    [item] = overview(client)["items"]
    assert (item["gross"], item["missing_rates"]) == ("1000.00", True)


def test_imported_rdb_waits_for_confirmation_and_is_linked_once(
    client: TestClient, session: Session
):
    applied = rdb(session, "-500.00", date(2026, 3, 2))
    redeemed = rdb(session, "100.00", date(2026, 3, 9))
    rdb(session, "-10.00", date(2026, 3, 3), account_type="credit_card")
    pending = overview(client)["pending"]
    assert [(p["kind"], p["amount"], p["date"]) for p in pending] == [
        ("contribution", "500.00", "2026-03-02"),
        ("redemption", "100.00", "2026-03-09"),
    ]

    box = create(client)
    # Valor e data vêm do lançamento; o que o pedido disser é ignorado.
    response = move(client, box, kind="contribution", transaction_id=str(applied.id), amount="9")
    assert response.status_code == 201, response.text
    assert move(client, box, kind="redemption", transaction_id=str(redeemed.id)).status_code == 201
    data = overview(client)
    assert data["pending"] == []
    assert [(m["amount"], m["linked"]) for m in data["items"][0]["movements"]] == [
        ("500.00", True),
        ("100.00", True),
    ]
    assert data["items"][0]["principal"] == "400.00"

    again = move(client, box, kind="contribution", transaction_id=str(applied.id))
    assert again.status_code == 409


def test_link_refuses_the_wrong_direction_and_other_transactions(
    client: TestClient, session: Session
):
    applied = rdb(session, "-500.00", date(2026, 3, 2))
    purchase = rdb(session, "-20.00", date(2026, 3, 3))
    purchase.bank_type = "Compra no débito"
    session.commit()
    box = create(client)
    for body in (
        {"kind": "redemption", "transaction_id": str(applied.id)},
        {"kind": "contribution", "transaction_id": str(purchase.id)},
    ):
        response = move(client, box, **body)
        assert (response.status_code, "RDB" in response.json()["detail"]) == (422, True)


def test_removing_the_transaction_removes_the_movement(client: TestClient, session: Session):
    applied = rdb(session, "-500.00", date(2026, 3, 2))
    box = create(client)
    move(client, box, kind="contribution", transaction_id=str(applied.id))
    session.delete(applied)
    session.commit()
    session.expire_all()
    assert overview(client)["items"][0]["movements"] == []


@pytest.mark.parametrize(
    "body",
    [
        {"kind": "contribution", "amount": "10.00"},
        {"kind": "contribution", "date": "2026-03-13", "amount": "10.00"},
        {"kind": "contribution", "date": "2026-03-02", "amount": "0"},
        {"kind": "contribution", "date": "2026-03-02", "amount": "1.001"},
        {"kind": "saque", "date": "2026-03-02", "amount": "1"},
    ],
)
def test_invalid_movements_are_refused(client: TestClient, body: dict):
    assert move(client, create(client), **body).status_code == 422


def test_redemption_above_the_estimate_is_kept_with_a_warning(client: TestClient):
    box = create(client)
    move(client, box, kind="contribution", date="2026-03-02", amount="100.00")
    move(client, box, kind="redemption", date="2026-03-05", amount="100.40")
    item = overview(client)["items"][0]
    assert item["principal"] == "0.00"
    assert [m["shortfall"] for m in item["movements"]] == [None, "0.40"]


def test_full_redemption_empties_the_box(client: TestClient):
    box = create(client)
    move(client, box, kind="contribution", date="2026-03-02", amount="100.00")
    move(client, box, kind="redemption", date="2026-03-05", amount="99.00", closes_all=True)
    item = overview(client)["items"][0]
    assert (item["principal"], item["lots"], item["movements"][1]["shortfall"]) == (
        "0.00",
        [],
        None,
    )


def test_edit_and_delete(client: TestClient, session: Session):
    applied = rdb(session, "-500.00", date(2026, 3, 2))
    box = create(client)
    move(client, box, kind="contribution", transaction_id=str(applied.id))
    changed = client.put(f"/investments/{box}", json={"name": "Viagem", "cdi_percent": "110.5"})
    assert changed.status_code == 200
    item = overview(client)["items"][0]
    assert (item["name"], item["cdi_percent"]) == ("Viagem", "110.50")

    movement = item["movements"][0]["id"]
    assert client.delete(f"/investments/{box}/movements/{movement}").status_code == 204
    assert client.delete(f"/investments/{box}/movements/{movement}").status_code == 404
    assert len(overview(client)["pending"]) == 1

    move(client, box, kind="contribution", transaction_id=str(applied.id))
    assert client.delete(f"/investments/{box}").status_code == 204
    data = overview(client)
    assert (data["items"], len(data["pending"])) == ([], 1)


def test_refresh_fetches_from_the_oldest_movement(client: TestClient):
    asked = []

    def fake(series, start, end):
        asked.append((series, start, end))
        return [(end - timedelta(days=1), Decimal("0.05"))]

    app.dependency_overrides[get_fetcher] = lambda: fake
    box = create(client)
    move(client, box, kind="contribution", date="2025-01-10", amount="10.00")
    response = client.post("/investments/rates/refresh")
    assert response.json() == {"status": "updated", "message": None, "last_date": "2026-03-11"}
    assert asked[0] == (12, date(2025, 1, 10), TODAY)


def test_refresh_reports_unavailability_and_the_last_rate(client: TestClient, session: Session):
    store_rates(session)

    def down(*_args):
        raise RatesUnavailable("fora")

    app.dependency_overrides[get_fetcher] = lambda: down
    response = client.post("/investments/rates/refresh")
    assert response.status_code == 200
    body = response.json()
    assert (body["status"], body["last_date"]) == ("unavailable", "2026-03-02")
    assert "Banco Central" in body["message"]


def test_refresh_can_be_turned_off(client: TestClient):
    app.dependency_overrides[get_fetcher] = lambda: None
    assert client.post("/investments/rates/refresh").json()["status"] == "disabled"


def test_new_contribution_on_the_day_the_box_was_emptied_remains(
    client: TestClient, session: Session
):
    box = create(client)
    day = date(2026, 3, 10)
    steps = [("contribution", "100.00"), ("redemption", "100.00"), ("contribution", "50.00")]
    for minute, (kind, amount) in enumerate(steps):
        # `created_at` explícito: o relógio do Windows pode empatar registros seguidos.
        session.add(
            InvestmentMovement(
                investment_id=uuid.UUID(box),
                kind=kind,
                date=day,
                amount=Decimal(amount),
                closes_all=kind == "redemption",
                created_at=datetime(2026, 3, 10, 12, minute, tzinfo=UTC),
            )
        )
    session.commit()

    [item] = overview(client)["items"]

    assert [lot["principal"] for lot in item["lots"]] == ["50.00"]
