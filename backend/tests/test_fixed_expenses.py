"""Gastos fixos: vencimento, estados, vigência, sugestão de lançamento, desfazer e API."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import app
from app.models import Account, Category, FixedExpense, FixedExpensePayment, Transaction
from app.seed import seed_defaults
from app.services import fixed_expenses as service
from app.services.clock import get_today
from app.services.importing import confirm_import, undo_import

TODAY = date(2026, 12, 16)


def D(value: str) -> Decimal:
    return Decimal(value)


# --- Funções puras ----------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("year", "month", "expected"),
    [
        (2026, 1, date(2026, 1, 31)),
        (2026, 2, date(2026, 2, 28)),
        (2028, 2, date(2028, 2, 29)),
        (2026, 4, date(2026, 4, 30)),
    ],
)
def test_day_31_falls_on_the_last_day_of_short_months(year, month, expected):
    assert service.due_date(date(year, month, 1), 31) == expected


@pytest.mark.parametrize(
    ("paid", "due", "expected"),
    [
        (False, date(2026, 12, 15), "overdue"),
        (False, TODAY, "expected"),  # vence hoje: ainda não venceu
        (False, date(2026, 12, 17), "expected"),
        (True, date(2026, 12, 1), "paid"),
    ],
)
def test_status(paid, due, expected):
    assert service.status_of(paid, due, TODAY) == expected


def candidate(name: str, amount: str, day: date, category_id=None) -> service.Candidate:
    return service.Candidate(uuid.uuid4(), name, D(amount), day, "Conta", category_id)


def test_suggestions_need_a_close_amount_and_date():
    due = date(2026, 12, 1)
    near = candidate("Boleto Academia", "99.90", date(2026, 11, 30))  # virada do mês
    edge = candidate("Outro", "120.00", date(2026, 12, 11))
    far_date = candidate("Academia", "100.00", date(2026, 12, 12))
    far_amount = candidate("Academia", "120.01", date(2026, 12, 1))

    found = service.suggest([edge, far_date, far_amount, near], "Academia", None, D("100.00"), due)

    assert found == [near, edge]


def test_suggestions_rank_name_and_category_before_amount():
    due = date(2026, 12, 10)
    category = uuid.uuid4()
    exact = candidate("Pix qualquer", "100.00", due)
    by_name = candidate("Compra - ACADEMIA CORPO", "105.00", due)
    by_category = candidate("Outra coisa", "102.00", due, category)

    found = service.suggest([exact, by_name, by_category], "Academia", category, D("100.00"), due)

    assert found == [by_name, by_category, exact]


# --- Com banco --------------------------------------------------------------------------------


@pytest.fixture
def api(client: TestClient, session: Session) -> TestClient:
    seed_defaults(session)
    app.dependency_overrides[get_today] = lambda: TODAY
    return client


@pytest.fixture
def accounts(session: Session) -> dict[str, Account]:
    made = {
        "checking": Account(name="Conta", type="checking", institution="nubank"),
        "card": Account(
            name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
        ),
    }
    session.add_all(made.values())
    session.commit()
    return made


def category_id(session: Session, name: str) -> str:
    return str(session.scalar(select(Category.id).where(Category.name == name)))


def add_tx(session: Session, account: Account, text: str, amount: str, day: date, **extra):
    transaction = Transaction(
        account_id=account.id,
        description=text,
        amount=D(amount),
        date=day,
        effective_date=day,
        type="debit" if D(amount) < 0 else "credit",
        source="csv",
        dedup_hash=uuid.uuid4().hex,
        **extra,
    )
    session.add(transaction)
    session.commit()
    return str(transaction.id)


def create(api: TestClient, session: Session, **over) -> str:
    body = {
        "name": "Academia",
        "category_id": category_id(session, "Saúde"),
        "amount": "99.90",
        "due_day": 10,
        "starts_on": "2026-10-01",
    } | over
    response = api.post("/fixed-expenses", json=body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def month(api: TestClient, value: str = "2026-12") -> dict:
    return api.get("/fixed-expenses", params={"month": value}).json()


def only(api: TestClient, value: str = "2026-12") -> dict:
    (item,) = month(api, value)["items"]
    return item


def test_occurrences_follow_the_validity(api, session):
    create(api, session)

    assert month(api, "2026-09")["items"] == []
    assert only(api, "2026-11")["status"] == "overdue"
    item = only(api)
    assert (item["expected"], item["due_date"], item["status"]) == (
        "99.90",
        "2026-12-10",
        "overdue",
    )
    assert only(api, "2027-01")["status"] == "expected"
    assert month(api, "2026-11")["closed"] is True
    assert month(api)["closed"] is False


def test_changing_the_value_does_not_rewrite_the_past(api, session):
    expense = create(api, session)
    response = api.put(
        f"/fixed-expenses/{expense}",
        json={
            "name": "Academia nova",
            "category_id": category_id(session, "Saúde"),
            "amount": "120.00",
            "due_day": 31,
        },
    )
    assert response.status_code == 200, response.text

    assert (only(api, "2026-11")["expected"], only(api, "2026-11")["due_date"]) == (
        "99.90",
        "2026-11-10",
    )
    assert (only(api)["expected"], only(api)["due_date"]) == ("120.00", "2026-12-31")
    assert only(api, "2027-02")["due_date"] == "2027-02-28"


def test_editing_a_future_expense_keeps_its_start(api, session):
    expense = create(api, session, starts_on="2027-03-01")
    body = {
        "name": "Academia",
        "category_id": category_id(session, "Saúde"),
        "amount": "80.00",
        "due_day": 10,
    }
    api.put(f"/fixed-expenses/{expense}", json=body)

    assert month(api)["items"] == []
    assert only(api, "2027-03")["expected"] == "80.00"


def test_ending_keeps_the_past_and_a_month_already_paid(api, session):
    expense = create(api, session)
    api.put(f"/fixed-expenses/{expense}/months/2026-12/payment", json={})

    assert api.delete(f"/fixed-expenses/{expense}").status_code == 204

    assert only(api)["status"] == "paid"
    assert only(api, "2026-11")["expected"] == "99.90"
    assert month(api, "2027-01")["items"] == []


def test_a_paid_month_reopens_even_after_the_expense_ended(api, session):
    expense = create(api, session)
    api.put(f"/fixed-expenses/{expense}/months/2026-12/payment", json={})
    api.delete(f"/fixed-expenses/{expense}")

    api.delete(f"/fixed-expenses/{expense}/months/2026-12/payment")

    assert (only(api)["status"], only(api)["expected"]) == ("overdue", "99.90")
    assert month(api, "2027-01")["items"] == []


def test_prepaid_month_reopens_after_ending_with_an_unpaid_gap(api, session):
    expense = create(api, session)
    payment = f"/fixed-expenses/{expense}/months/2027-01/payment"
    assert api.put(payment, json={"amount": "95.00"}).status_code == 204
    assert api.delete(f"/fixed-expenses/{expense}").status_code == 204
    assert only(api, "2027-01")["status"] == "paid"

    assert api.delete(payment).status_code == 204

    assert month(api)["items"] == []
    january = only(api, "2027-01")
    assert (january["status"], january["expected"], january["ended"]) == ("expected", "99.90", True)
    assert month(api, "2027-02")["items"] == []


def test_renaming_keeps_a_scheduled_change(api, session):
    expense = create(api, session)
    body = {
        "name": "Academia",
        "category_id": category_id(session, "Saúde"),
        "amount": "120.00",
        "due_day": 10,
        "starts_on": "2027-03-01",
    }
    api.put(f"/fixed-expenses/{expense}", json=body)

    renamed = body | {"name": "Outro nome", "amount": "99.90", "starts_on": "2026-12-01"}
    api.put(f"/fixed-expenses/{expense}", json=renamed)

    assert only(api)["name"] == "Outro nome"
    assert only(api, "2027-03")["expected"] == "120.00"


def test_ending_before_it_ever_applied_deletes_it(api, session):
    expense = create(api, session, starts_on="2027-03-01")

    api.delete(f"/fixed-expenses/{expense}")

    assert session.scalar(select(func.count()).select_from(FixedExpense)) == 0


def test_manual_payment_and_totals(api, session):
    gym = create(api, session)
    create(api, session, name="Celular", amount="50.00", due_day=20)

    response = api.put(
        f"/fixed-expenses/{gym}/months/2026-12/payment",
        json={"amount": "89.90", "paid_on": "2026-12-09"},
    )
    assert response.status_code == 204, response.text

    data = month(api)
    assert (data["expected_total"], data["paid_total"], data["open_total"]) == (
        "149.90",
        "89.90",
        "50.00",
    )
    paid = data["items"][0]
    assert (paid["status"], paid["payment"]["amount"], paid["payment"]["transaction"]) == (
        "paid",
        "89.90",
        None,
    )
    assert session.scalar(select(func.count()).select_from(Transaction)) == 0

    assert api.delete(f"/fixed-expenses/{gym}/months/2026-12/payment").status_code == 204
    assert month(api)["paid_total"] == "0.00"
    assert api.delete(f"/fixed-expenses/{gym}/months/2026-12/payment").status_code == 404


def test_payment_rules(api, session):
    gym = create(api, session)
    url = f"/fixed-expenses/{gym}/months"

    assert api.put(f"{url}/2026-09/payment", json={}).status_code == 422
    assert api.put(f"{url}/2026-12/payment", json={"paid_on": "2026-12-17"}).status_code == 422
    assert api.put(f"{url}/2026-12/payment", json={"amount": "0"}).status_code == 422
    # Mês passado sem data: o vencimento. Mês futuro pago adiantado: hoje, nunca uma data futura.
    api.put(f"{url}/2026-11/payment", json={})
    api.put(f"{url}/2027-01/payment", json={})
    assert only(api, "2026-11")["payment"]["paid_on"] == "2026-11-10"
    assert only(api, "2027-01")["payment"]["paid_on"] == "2026-12-16"


def test_create_validates(api, session):
    body = {"name": "X", "category_id": category_id(session, "Renda"), "amount": "1", "due_day": 1}
    assert api.post("/fixed-expenses", json=body).status_code == 422
    body["category_id"] = category_id(session, "Saúde")
    for bad in ({"due_day": 32}, {"due_day": 0}, {"amount": "0"}, {"name": "   "}):
        assert api.post("/fixed-expenses", json=body | bad).status_code == 422, bad
    assert api.delete(f"/fixed-expenses/{uuid.uuid4()}").status_code == 404


def test_suggests_only_checking_outflows_outside_the_card(api, session, accounts):
    gym = create(api, session)
    good = add_tx(session, accounts["checking"], "Academia", "-99.90", date(2026, 12, 10))
    add_tx(session, accounts["card"], "Academia", "-99.90", date(2026, 12, 10))
    add_tx(session, accounts["checking"], "Academia", "99.90", date(2026, 12, 10))
    add_tx(
        session,
        accounts["checking"],
        "Academia",
        "-99.90",
        date(2026, 12, 10),
        exclude_from_reports=True,
    )

    assert [s["id"] for s in only(api)["suggestions"]] == [good]
    assert only(api)["status"] == "overdue"  # sugerir não marca nada
    assert gym


def test_link_uses_the_transaction_and_cannot_pay_twice(api, session, accounts):
    gym = create(api, session)
    other = create(api, session, name="Pilates")
    tx = add_tx(session, accounts["checking"], "Academia", "-101.00", date(2026, 12, 8))
    stray = add_tx(session, accounts["checking"], "Mercado", "-500.00", date(2026, 12, 8))
    url = f"/fixed-expenses/{gym}/months/2026-12/link"
    before = api.get("/dashboard", params={"month": "2026-12"}).json()

    assert api.put(url, json={"transaction_id": stray}).status_code == 409
    assert api.put(url, json={"transaction_id": tx}).status_code == 204

    items = {item["name"]: item for item in month(api)["items"]}
    payment = items["Academia"]["payment"]
    assert (payment["amount"], payment["paid_on"], payment["transaction"]["id"]) == (
        "101.00",
        "2026-12-08",
        tx,
    )
    assert items["Pilates"]["suggestions"] == []
    assert (
        api.put(
            f"/fixed-expenses/{other}/months/2026-12/link", json={"transaction_id": tx}
        ).status_code
        == 409
    )
    # Pagar um gasto fixo não mexe no gasto realizado.
    assert api.get("/dashboard", params={"month": "2026-12"}).json() == before
    assert session.scalar(select(func.count()).select_from(Transaction)) == 2


def test_future_debit_cannot_be_linked_or_suggested(api, session, accounts):
    gym = create(api, session)
    tx = add_tx(session, accounts["checking"], "Academia", "-99.90", date(2026, 12, 17))
    url = f"/fixed-expenses/{gym}/months/2026-12/link"

    assert api.put(url, json={"transaction_id": tx}).status_code == 409
    item = only(api)
    assert item["payment"] is None
    assert item["suggestions"] == []


def test_a_manual_payment_can_still_be_linked_later(api, session, accounts):
    gym = create(api, session)
    api.put(f"/fixed-expenses/{gym}/months/2026-12/payment", json={})
    tx = add_tx(session, accounts["checking"], "Academia", "-99.90", date(2026, 12, 11))

    assert [s["id"] for s in only(api)["suggestions"]] == [tx]
    api.put(f"/fixed-expenses/{gym}/months/2026-12/link", json={"transaction_id": tx})

    assert only(api)["payment"]["transaction"]["id"] == tx
    assert session.scalar(select(func.count()).select_from(FixedExpensePayment)) == 1


def test_undoing_the_import_reopens_the_occurrence(api, session, accounts):
    gym = create(api, session)
    content = (
        "Data,Valor,Identificador,Descrição\n"
        "10/12/2026,-99.90,11111111-1111-4111-8111-111111111111,Compra no débito - Academia\n"
    ).encode()
    result = confirm_import(session, accounts["checking"], "x.csv", content, {})
    tx = only(api)["suggestions"][0]["id"]
    api.put(f"/fixed-expenses/{gym}/months/2026-12/link", json={"transaction_id": tx})

    undo_import(session, result.log.id)

    item = only(api)
    assert (item["status"], item["payment"], item["suggestions"]) == ("overdue", None, [])
    confirm_import(session, accounts["checking"], "x.csv", content, {})
    assert len(only(api)["suggestions"]) == 1
