"""Ligar o pagamento de fatura do extrato ("Pagamento de fatura") ao do cartão."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction
from app.seed import seed_defaults
from app.services import importing
from app.services.bill_links import PaymentSide, match_candidates, nearest_due_date
from app.services.importing import confirm_import


def side(account_id: uuid.UUID, day: str, amount: str, institution: str = "nubank") -> PaymentSide:
    return PaymentSide(
        transaction_id=uuid.uuid4(),
        account_id=account_id,
        institution=institution,
        date=date.fromisoformat(day),
        amount=Decimal(amount),
    )


CHECKING, CARD_A, CARD_B = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()


def test_single_candidate_is_not_ambiguous() -> None:
    payment = side(CHECKING, "2026-01-10", "794.63")
    receipt = side(CARD_A, "2026-01-11", "794.63")

    [match] = match_candidates([payment], [receipt])

    assert (match.payment, match.receipt, match.ambiguous) == (payment, receipt, False)


@pytest.mark.parametrize(
    "receipt",
    [
        side(CARD_A, "2026-01-10", "794.62"),  # valor diferente
        side(CARD_A, "2026-02-10", "794.63"),  # outro mês
        side(CARD_A, "2026-01-10", "794.63", "inter"),  # outro banco
    ],
)
def test_no_candidate(receipt: PaymentSide) -> None:
    assert match_candidates([side(CHECKING, "2026-01-10", "794.63")], [receipt]) == []


def test_two_cards_with_the_same_value_are_ambiguous() -> None:
    matches = match_candidates(
        [side(CHECKING, "2026-01-10", "100.00")],
        [side(CARD_A, "2026-01-10", "100.00"), side(CARD_B, "2026-01-10", "100.00")],
    )

    assert [m.ambiguous for m in matches] == [True, True]


def test_two_payments_for_one_receipt_are_ambiguous() -> None:
    matches = match_candidates(
        [side(CHECKING, "2026-01-09", "100.00"), side(CHECKING, "2026-01-10", "100.00")],
        [side(CARD_A, "2026-01-10", "100.00")],
    )

    assert [m.ambiguous for m in matches] == [True, True]


def test_nearest_due_date_looks_at_neighbour_months() -> None:
    assert nearest_due_date(date(2026, 1, 12), closing_day=3, due_day=10) == date(2026, 1, 10)
    assert nearest_due_date(date(2025, 12, 30), closing_day=3, due_day=10) == date(2026, 1, 10)


def statement(*payments: tuple[str, str]) -> bytes:
    lines = ["Data,Valor,Identificador,Descrição"]
    lines += [f"{day},-{amount},{uuid.uuid4()},Pagamento de fatura" for day, amount in payments]
    return "\n".join(lines).encode()


def card_file(*rows: tuple[str, str, str]) -> bytes:
    lines = ["date,title,amount"]
    lines += [f'{day},{title},"{amount}"' for day, title, amount in rows]
    return "\n".join(lines).encode()


@pytest.fixture
def accounts(session: Session) -> tuple[Account, Account]:
    seed_defaults(session)
    checking = Account(name="Conta", type="checking", institution="nubank")
    card = Account(
        name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add_all([checking, card])
    session.commit()
    return checking, card


def load(session: Session, account: Account, content: bytes) -> uuid.UUID:
    return confirm_import(session, account, "a.csv", content, {}).log.id


def seed_two_partials(session: Session, accounts) -> tuple[uuid.UUID, uuid.UUID]:
    """Fatura de 300,00 (vence em 10/01) paga em duas partes. Devolve os ids das importações."""
    checking, card = accounts
    card_import = load(
        session,
        card,
        card_file(
            ("2025-12-15", "Loja", "300,00"),
            ("2026-01-08", "Pagamento recebido", "- 100,00"),
            ("2026-01-10", "Pagamento recebido", "- 200,00"),
        ),
    )
    statement_import = load(
        session, checking, statement(("08/01/2026", "100.00"), ("10/01/2026", "200.00"))
    )
    return card_import, statement_import


def link_first(client: TestClient) -> dict:
    suggestion = client.get("/bill-payments").json()["suggestions"][0]
    body = {
        "payment_id": suggestion["payment"]["transaction_id"],
        "receipt_id": suggestion["receipt"]["transaction_id"],
    }
    assert client.post("/bill-payments/links", json=body).status_code == 201
    return body


def payments_excluded(session: Session) -> list[bool]:
    session.expire_all()
    return [
        t.exclude_from_reports
        for t in session.scalars(select(Transaction))
        if t.description != "Loja"
    ]


def test_partial_payments_are_suggested_one_by_one(
    client: TestClient, session: Session, accounts
) -> None:
    seed_two_partials(session, accounts)

    data = client.get("/bill-payments").json()

    assert [
        (s["payment"]["amount"], s["ambiguous"], s["bill_total"], s["is_partial"])
        for s in data["suggestions"]
    ] == [("200.00", False, "300.00", True), ("100.00", False, "300.00", True)]
    assert data["suggestions"][0]["bill_due_date"] == "2026-01-10"
    assert data["links"] == [] and data["unmatched"] == []
    # consultar nunca liga nada sozinho
    assert not any(t.transfer_pair_id for t in session.scalars(select(Transaction)))


def test_payment_without_the_card_side_is_unmatched(
    client: TestClient, session: Session, accounts
) -> None:
    load(session, accounts[0], statement(("08/01/2026", "100.00")))

    data = client.get("/bill-payments").json()

    assert data["suggestions"] == []
    assert [p["amount"] for p in data["unmatched"]] == ["100.00"]


def test_link_and_unlink_keep_payments_out_of_reports(
    client: TestClient, session: Session, accounts
) -> None:
    seed_two_partials(session, accounts)
    assert all(payments_excluded(session))

    body = link_first(client)
    data = client.get("/bill-payments").json()

    [link] = data["links"]
    assert link["payment"]["transaction_id"] == body["payment_id"]
    assert len(data["suggestions"]) == 1
    assert all(payments_excluded(session))

    other = session.scalar(select(Category).where(Category.name == "Outros"))
    for transaction_id in body.values():
        client.patch(
            f"/transactions/{transaction_id}/category", json={"category_id": str(other.id)}
        )
    assert all(payments_excluded(session))

    assert client.delete(f"/bill-payments/links/{link['pair_id']}").status_code == 204
    assert client.get("/bill-payments").json()["links"] == []
    assert all(payments_excluded(session))
    assert client.delete(f"/bill-payments/links/{link['pair_id']}").status_code == 404


def test_link_rejects_repeated_and_invalid_pairs(
    client: TestClient, session: Session, accounts
) -> None:
    seed_two_partials(session, accounts)
    first, second = client.get("/bill-payments").json()["suggestions"]
    mismatched = {
        "payment_id": first["payment"]["transaction_id"],
        "receipt_id": second["receipt"]["transaction_id"],
    }
    assert client.post("/bill-payments/links", json=mismatched).status_code == 409

    body = link_first(client)

    assert client.post("/bill-payments/links", json=body).status_code == 409


@pytest.mark.parametrize("undone", [0, 1], ids=["fatura", "extrato"])
def test_undoing_either_side_clears_the_pair(
    client: TestClient, session: Session, accounts, undone: int
) -> None:
    imports = seed_two_partials(session, accounts)
    link_first(client)

    assert client.delete(f"/imports/{imports[undone]}").status_code == 200

    session.expire_all()
    assert not any(t.transfer_pair_id for t in session.scalars(select(Transaction)))
    assert client.get("/bill-payments").json()["links"] == []


@pytest.mark.parametrize("gone", [0, 1], ids=["sem a fatura", "sem o extrato"])
def test_link_confirmed_during_an_undo_does_not_hide_the_other_side(
    client: TestClient, session: Session, accounts, monkeypatch: pytest.MonkeyPatch, gone: int
) -> None:
    imports = seed_two_partials(session, accounts)
    unlink = importing.unlink_pairs_of_import

    def unlink_then_link(undo_session: Session, import_id: uuid.UUID) -> None:
        unlink(undo_session, import_id)
        link_first(client)  # a confirmação chega antes de o lote ser apagado

    monkeypatch.setattr(importing, "unlink_pairs_of_import", unlink_then_link)
    assert client.delete(f"/imports/{imports[gone]}").status_code == 200

    data = client.get("/bill-payments").json()

    assert data["links"] == []
    if gone == 0:  # sobraram os dois pagamentos da conta
        assert sorted(p["amount"] for p in data["unmatched"]) == ["100.00", "200.00"]
    else:  # reimportado o extrato, os dois recebimentos do cartão têm par de novo
        load(session, accounts[0], statement(("08/01/2026", "100.00"), ("10/01/2026", "200.00")))
        assert len(client.get("/bill-payments").json()["suggestions"]) == 2


def test_orphan_link_is_suggested_and_can_be_linked_again(
    client: TestClient, session: Session, accounts
) -> None:
    seed_two_partials(session, accounts)
    body = link_first(client)
    receipt = session.get(Transaction, uuid.UUID(body["receipt_id"]))
    receipt.transfer_pair_id = None  # sobra só a ponta da conta, com o id do par
    session.commit()

    suggested = [
        s["payment"]["transaction_id"] for s in client.get("/bill-payments").json()["suggestions"]
    ]

    assert body["payment_id"] in suggested
    assert client.post("/bill-payments/links", json=body).status_code == 201
    assert len(client.get("/bill-payments").json()["links"]) == 1


def test_batch_link_refuses_a_pair_that_is_no_longer_the_only_one(
    client: TestClient, session: Session, accounts
) -> None:
    checking, card = accounts
    other = Account(
        name="Outro cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add(other)
    session.commit()
    load(session, checking, statement(("10/01/2026", "200.00")))
    for account in (card, other):
        load(session, account, card_file(("2026-01-10", "Pagamento recebido", "- 200,00")))
    first = client.get("/bill-payments").json()["suggestions"][0]
    body = {
        "payment_id": first["payment"]["transaction_id"],
        "receipt_id": first["receipt"]["transaction_id"],
    }

    refused = client.post("/bill-payments/links", json=body | {"require_unique": True})
    assert refused.status_code == 409
    assert "mais de uma" in refused.json()["detail"]
    # A escolha à mão continua valendo para o caso ambíguo.
    assert client.post("/bill-payments/links", json=body).status_code == 201
