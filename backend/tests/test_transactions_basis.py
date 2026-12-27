"""Lista de lançamentos por data da compra ou por data de caixa (`basis`)."""

import uuid
from datetime import date, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Account, Transaction


@pytest.fixture
def account(session: Session) -> Account:
    account = Account(
        name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add(account)
    session.commit()
    return account


def add(
    session: Session,
    account: Account,
    description: str,
    day: date,
    effective: date,
    **extra: object,
) -> None:
    session.add(
        Transaction(
            account_id=account.id,
            description=description,
            amount=Decimal("-10.00"),
            date=day,
            effective_date=effective,
            type="debit",
            source="csv",
            dedup_hash=uuid.uuid4().hex,
            **extra,
        )
    )
    session.commit()


def names(client: TestClient, **params: object) -> tuple[list[str], int]:
    body = client.get("/transactions", params=params).json()
    return [item["description"] for item in body["items"]], body["total"]


MARCH = {"date_from": "2026-03-01", "date_to": "2026-03-31"}
APRIL = {"date_from": "2026-04-01", "date_to": "2026-04-30"}


def test_month_filter_follows_the_chosen_basis(
    client: TestClient, session: Session, account: Account
) -> None:
    add(session, account, "MARCO", date(2026, 3, 20), date(2026, 4, 10))

    for params in ({}, {"basis": "date"}):
        assert names(client, **MARCH, **params) == (["MARCO"], 1)
        assert names(client, **APRIL, **params) == ([], 0)
    assert names(client, **MARCH, basis="effective_date") == ([], 0)
    assert names(client, **APRIL, basis="effective_date") == (["MARCO"], 1)


def test_order_follows_the_chosen_basis(
    client: TestClient, session: Session, account: Account
) -> None:
    add(session, account, "A", date(2026, 3, 1), date(2026, 4, 10))
    add(session, account, "B", date(2026, 3, 2), date(2026, 3, 2))
    add(session, account, "C", date(2026, 3, 3), date(2026, 4, 10))

    assert names(client)[0] == ["C", "B", "A"]
    # Mesma fatura: dentro dela, a compra mais recente vem primeiro.
    assert names(client, basis="effective_date")[0] == ["C", "A", "B"]


@pytest.mark.parametrize("basis", ["date", "effective_date"])
def test_pagination_breaks_ties_by_id(
    client: TestClient, session: Session, account: Account, basis: str
) -> None:
    ids = [uuid.UUID(int=n) for n in (3, 1, 5, 2, 4)]
    for row_id in ids:
        add(
            session,
            account,
            str(row_id.int),
            date(2026, 3, 1),
            date(2026, 4, 10),
            id=row_id,
            created_at=datetime(2026, 3, 1, 12, 0),
        )

    pages = [names(client, basis=basis, limit=2, offset=offset)[0] for offset in (0, 2, 4)]

    assert pages == [["5", "4"], ["3", "2"], ["1"]]


def test_unknown_basis_is_rejected(client: TestClient) -> None:
    assert client.get("/transactions", params={"basis": "vencimento"}).status_code == 422
