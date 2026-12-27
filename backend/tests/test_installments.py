"""Projeção das parcelas futuras: função pura + endpoint."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.main import app
from app.models import Account
from app.seed import seed_defaults
from app.services.clock import get_today
from app.services.installments import Card, CardRow, Projection, project_installments

CARD = Card(id=uuid.UUID(int=1), name="Cartão", closing_day=3, due_day=10)
OTHER_CARD = Card(id=uuid.UUID(int=2), name="Outro", closing_day=3, due_day=10)
TODAY = date(2026, 1, 5)


def row(
    day: str,
    number: int | None = None,
    total: int | None = None,
    amount: str = "-100.00",
    name: str = "Loja",
    card: Card = CARD,
    bill: str | None = None,
) -> CardRow:
    """`bill` identifica o arquivo importado; sem ele, cada data é um arquivo (uma fatura)."""
    purchased = date.fromisoformat(day)
    return CardRow(
        card_id=card.id,
        import_id=uuid.uuid5(card.id, bill or day),
        date=purchased,
        amount=Decimal(amount),
        description=name,
        installment_number=number,
        total_installments=total,
    )


def project(*rows: CardRow, today: date = TODAY, cards=(CARD, OTHER_CARD)) -> Projection:
    return project_installments(rows, cards, today)


def numbers(projection: Projection) -> list[tuple[str, int, str]]:
    return [
        (item.due_date.isoformat(), item.installment_number, str(item.amount))
        for item in projection.items
    ]


@pytest.mark.parametrize("order", [1, -1])
def test_several_imported_bills_of_one_purchase_count_once(order: int) -> None:
    rows = [row("2025-11-10", 1, 4), row("2025-12-10", 2, 4), row("2026-01-10", 3, 4)]

    projection = project(*rows[::order], today=date(2026, 1, 11))

    assert numbers(projection) == [("2026-03-10", 4, "100.00")]


def test_rounding_cents_on_first_installment_stay_one_purchase() -> None:
    projection = project(
        row("2025-12-10", 1, 3, "-33.34"),
        row("2026-01-10", 2, 3, "-33.33"),
        today=date(2026, 1, 11),
    )

    assert numbers(projection) == [("2026-03-10", 3, "33.33")]


def test_two_identical_purchases_on_the_same_day_are_two() -> None:
    projection = project(row("2025-12-10", 1, 2), row("2025-12-10", 1, 2))

    assert [n for _, n, _ in numbers(projection)] == [2, 2]


def test_twins_where_only_one_advanced() -> None:
    # A fatura de janeiro trouxe só uma das duas: a outra não é cobrada numa fatura já importada.
    projection = project(
        row("2025-12-10", 1, 4),
        row("2025-12-10", 1, 4),
        row("2026-01-10", 2, 4),
        today=date(2026, 1, 11),
    )

    assert [n for _, n, _ in numbers(projection)] == [3, 3, 4, 4]
    assert [d for d, _, _ in numbers(projection)] == [
        "2026-03-10",
        "2026-03-10",
        "2026-04-10",
        "2026-04-10",
    ]


def test_same_store_in_consecutive_months_are_two_purchases() -> None:
    projection = project(row("2025-12-10", 2, 3), row("2025-12-10", 1, 3), today=date(2025, 12, 11))

    assert numbers(projection) == [
        ("2026-02-10", 2, "100.00"),
        ("2026-02-10", 3, "100.00"),
        ("2026-03-10", 3, "100.00"),
    ]


def test_same_store_with_different_amount_total_or_card_stays_apart() -> None:
    projection = project(
        row("2025-12-10", 1, 2),
        row("2025-12-10", 1, 2, "-40.00"),
        row("2025-12-10", 1, 3),
        row("2025-12-10", 1, 2, card=OTHER_CARD),
    )

    assert len(projection.items) == 5


def test_date_of_purchase_repeated_in_later_bills_still_counts_once() -> None:
    # Se o banco repetir a data da compra em todas as faturas, quem diz a fatura é o arquivo.
    projection = project(
        row("2025-10-10", 1, 5, bill="nov"),
        row("2025-10-20", bill="nov"),
        row("2025-10-10", 3, 5, bill="jan"),
        row("2025-12-15", bill="jan"),
        row("2025-12-20", bill="jan"),
    )

    assert numbers(projection) == [("2026-02-10", 4, "100.00"), ("2026-03-10", 5, "100.00")]


def test_turn_of_the_year() -> None:
    projection = project(row("2026-11-10", 1, 4), today=date(2026, 11, 11))

    assert [d for d, _, _ in numbers(projection)] == ["2027-01-10", "2027-02-10", "2027-03-10"]


@pytest.mark.parametrize(
    ("closing_day", "due_day", "expected"),
    [
        (31, 7, ["2026-03-07", "2026-04-07", "2026-05-07"]),
        (20, 30, ["2026-02-28", "2026-03-30", "2026-04-30"]),
    ],
)
def test_short_months_do_not_skip_a_bill(closing_day: int, due_day: int, expected: list) -> None:
    card = Card(CARD.id, "Cartão", closing_day, due_day)

    projection = project(row("2026-01-15", 1, 4), cards=(card,))

    assert [d for d, _, _ in numbers(projection)] == expected


def test_due_day_right_after_closing_keeps_the_card_cycle_convention() -> None:
    # Fecha 29, vence 31: em fevereiro os dois caem no dia 28, então a fatura de fevereiro vence
    # em março, junto com a de março. É a convenção do `card_cycle`, a mesma da importação.
    card = Card(CARD.id, "Cartão", 29, 31)

    projection = project(row("2026-01-15", 1, 4), cards=(card,))

    assert [d for d, _, _ in numbers(projection)] == ["2026-03-31", "2026-03-31", "2026-04-30"]


def test_nothing_after_the_last_installment_or_for_refunds() -> None:
    projection = project(row("2025-12-10", 3, 3), row("2025-12-10", 1, 3, "100.00", "Estorno"))

    assert projection.items == []


def test_past_bills_are_counted_apart() -> None:
    projection = project(row("2025-09-10", 1, 6), today=date(2025, 12, 15))

    assert numbers(projection) == [
        ("2026-01-10", 4, "100.00"),
        ("2026-02-10", 5, "100.00"),
        ("2026-03-10", 6, "100.00"),
    ]
    assert projection.past_due_count == 2


def test_bill_due_today_is_still_upcoming() -> None:
    projection = project(row("2025-12-10", 1, 2), today=date(2026, 2, 10))

    assert len(projection.items) == 1 and projection.past_due_count == 0


# --- API --------------------------------------------------------------------------------------


@pytest.fixture
def card(session: Session, client: TestClient) -> Account:
    seed_defaults(session)
    account = Account(
        name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add(account)
    session.commit()
    app.dependency_overrides[get_today] = lambda: date(2026, 1, 11)
    return account


def upload(client: TestClient, account: Account, *lines: str) -> dict:
    content = "\n".join(["date,title,amount", *lines]).encode()
    response = client.post(
        "/imports",
        data={"account_id": str(account.id)},
        files={"file": ("fatura.csv", content, "text/csv")},
    )
    assert response.status_code in (200, 201), response.text
    return response.json()


def test_endpoint_groups_by_bill_and_survives_reimport_and_undo(
    client: TestClient, card: Account
) -> None:
    december = '2025-12-10,Loja - Parcela 1/3,"33,34"'
    january = '2026-01-10,Loja - Parcela 2/3,"33,33"'
    upload(client, card, december)
    second = upload(client, card, january)
    upload(client, card, december, january)  # reimportação: nada novo

    body = client.get("/installments").json()

    assert body["total"] == "33.33"
    assert body["past_due_count"] == 0
    [month] = body["months"]
    assert (month["month"], month["total"]) == ("2026-03", "33.33")
    [item] = month["items"]
    assert item["account_name"] == "Cartão"
    assert item["description"] == "Loja"
    assert item["category_name"] == "Outros"
    assert (item["installment_number"], item["total_installments"]) == (3, 3)
    assert (item["amount"], item["due_date"]) == ("33.33", "2026-03-10")

    client.delete(f"/imports/{second['import_id']}")

    after_undo = client.get("/installments").json()
    assert after_undo["total"] == "66.68"


def test_endpoint_without_installments(client: TestClient, card: Account) -> None:
    assert client.get("/installments").json() == {
        "total": "0.00",
        "past_due_count": 0,
        "months": [],
    }


def test_one_file_with_two_bills_counts_the_purchase_once(
    client: TestClient, card: Account
) -> None:
    upload(
        client,
        card,
        '2025-12-10,Loja - Parcela 1/3,"33,34"',
        '2026-01-10,Loja - Parcela 2/3,"33,33"',
    )

    [month] = client.get("/installments").json()["months"]

    assert [i["installment_number"] for i in month["items"]] == [3]


def test_bill_without_recurring_installments_does_not_hide_the_next_one() -> None:
    # Só uma compra à vista na fatura seguinte (aberta, ou reimportada): a 2/3 continua prevista.
    projection = project(row("2025-12-10", 1, 3), row("2026-01-10"), today=date(2026, 1, 11))

    assert [n for _, n, _ in numbers(projection)] == [2, 3]


def test_one_date_per_bill_is_not_ambiguous() -> None:
    projection = project(row("2025-12-10", 1, 4), row("2026-01-10", 2, 4), today=date(2026, 1, 11))

    assert [item.ambiguous for item in projection.items] == [False, False]


@pytest.mark.parametrize("bills", [("dez", "jan"), ("jan", "jan")])
def test_repeated_date_across_installments_is_flagged(bills: tuple[str, str]) -> None:
    # 2/4 e 3/4 com a mesma data: data da compra repetida (ou antecipação). Não dá para saber.
    projection = project(
        row("2025-12-10", 2, 4, bill=bills[0]), row("2025-12-10", 3, 4, bill=bills[1])
    )

    assert projection.items and all(item.ambiguous for item in projection.items)


def test_date_that_does_not_match_the_file_is_flagged() -> None:
    projection = project(row("2025-10-10", 3, 5, bill="jan"), row("2025-12-15", bill="jan"))

    assert projection.items and all(item.ambiguous for item in projection.items)


def test_projection_never_becomes_spending(client: TestClient, card: Account) -> None:
    upload(client, card, '2025-12-10,Loja - Parcela 1/3,"33,34"')
    before = client.get("/transactions").json()["total"]

    assert client.get("/installments").json()["months"]

    assert client.get("/transactions").json()["total"] == before
    params = {"month": "2026-02", "basis": "effective_date"}
    assert client.get("/dashboard", params=params).json()["month_spending"]["total"] == "0.00"
    report = client.get("/reports/monthly.csv", params=params)
    assert report.status_code == 200 and "Loja" not in report.content.decode("utf-8-sig")


def test_refund_numbered_like_an_installment_does_not_hide_the_forecast() -> None:
    projection = project(
        row("2025-12-10", 1, 3),
        row("2026-01-10", 2, 2, "50.00", "Outra loja"),  # estorno: valor positivo
    )

    assert [item.installment_number for item in projection.items] == [2, 3]
