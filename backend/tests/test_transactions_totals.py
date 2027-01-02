"""Entradas e saídas de tudo o que o filtro encontra (spec 0142)."""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event, insert
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction


@pytest.fixture
def account(session: Session) -> Account:
    account = Account(name="Conta", type="checking", institution="nubank")
    session.add(account)
    session.commit()
    return account


def add(session: Session, account: Account, amount: str, **over) -> Transaction:
    day = over.pop("date", date(2026, 3, 10))
    transaction = Transaction(
        account_id=account.id,
        amount=Decimal(amount),
        type="debit" if amount.startswith("-") else "credit",
        date=day,
        effective_date=over.pop("effective_date", day),
        source="manual",
        dedup_hash=f"h{session.query(Transaction).count()}",
        **({"description": "Compra"} | over),
    )
    session.add(transaction)
    session.commit()
    return transaction


def totals(client: TestClient, **params) -> tuple[str, str]:
    body = client.get("/transactions", params=params).json()
    return body["total_in"], body["total_out"]


def test_totals_cover_every_page(client: TestClient, session: Session, account: Account) -> None:
    for amount in ("-0.10", "-0.20", "-1000.00", "0.30", "50.00"):
        add(session, account, amount)

    assert totals(client) == ("50.30", "-1000.30")
    assert totals(client, limit=1, offset=3) == ("50.30", "-1000.30")


def test_nothing_found_is_zero(client: TestClient, account: Account) -> None:
    assert totals(client) == ("0.00", "0.00")


def test_each_filter_counts(client: TestClient, session: Session, account: Account) -> None:
    other = Account(name="Outra", type="checking", institution="inter")
    category = Category(name="Teste de total", kind="expense")
    session.add_all([other, category])
    session.commit()
    add(session, account, "-10.00", description="Uber")
    add(session, other, "-20.00", category_id=category.id)
    add(session, account, "-40.00", exclude_from_reports=True)
    add(session, account, "5.00", date=date(2026, 4, 1))

    assert totals(client) == ("5.00", "-70.00")
    assert totals(client, account_id=str(other.id)) == ("0.00", "-20.00")
    assert totals(client, category_id=str(category.id)) == ("0.00", "-20.00")
    assert totals(client, q="uber") == ("0.00", "-10.00")
    assert totals(client, exclude_from_reports=True) == ("0.00", "-40.00")
    assert totals(client, exclude_from_reports=False) == ("5.00", "-30.00")
    assert totals(client, date_from="2026-04-01", date_to="2026-04-30") == ("5.00", "0.00")


def test_the_period_follows_the_basis(
    client: TestClient, session: Session, account: Account
) -> None:
    add(session, account, "-9.90", date=date(2026, 3, 30), effective_date=date(2026, 4, 12))
    march = {"date_from": "2026-03-01", "date_to": "2026-03-31"}

    assert totals(client, **march) == ("0.00", "-9.90")
    assert totals(client, **march, basis="effective_date") == ("0.00", "0.00")


def test_a_write_in_the_middle_of_the_read_does_not_split_rows_from_totals(
    client: TestClient, session: Session, account: Account
) -> None:
    add(session, account, "-10.00")
    written = []

    def write_before_the_page(connection, cursor, statement, parameters, context, executemany):
        if written or "LIMIT" not in statement or "transactions" not in statement:
            return
        written.append(True)
        connection.execute(
            insert(Transaction).values(
                account_id=account.id,
                amount=Decimal("-20.00"),
                type="debit",
                date=date(2026, 3, 10),
                effective_date=date(2026, 3, 10),
                source="manual",
                description="Outra",
                dedup_hash="no-meio",
            )
        )

    engine = session.get_bind()
    event.listen(engine, "before_cursor_execute", write_before_the_page)
    try:
        body = client.get("/transactions").json()
    finally:
        event.remove(engine, "before_cursor_execute", write_before_the_page)

    assert written
    assert body["total"] == len(body["items"])
    assert Decimal(body["total_out"]) == sum(Decimal(item["amount"]) for item in body["items"])
