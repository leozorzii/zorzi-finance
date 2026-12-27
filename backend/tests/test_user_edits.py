"""N1h e N1i: a escolha do usuário manda, e os relatórios acompanham a categoria."""

import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction
from app.seed import seed_defaults
from app.services.importing import build_preview, confirm_import

STATEMENT = (Path(__file__).parent / "fixtures" / "nubank_statement_sample.csv").read_bytes()


@pytest.fixture
def imported(session: Session) -> dict[str, str]:
    """Extrato importado; devolve {nome da categoria: id}."""
    seed_defaults(session)
    account = Account(name="Conta", type="checking", institution="nubank")
    session.add(account)
    session.commit()
    confirm_import(session, account, "extrato.csv", STATEMENT, {})
    return {c.name: str(c.id) for c in session.scalars(select(Category))}


def set_category(client: TestClient, transaction: Transaction, category_id: str | None) -> dict:
    response = client.patch(
        f"/transactions/{transaction.id}/category", json={"category_id": category_id}
    )
    assert response.status_code == 200
    return response.json()


def test_removing_the_category_puts_the_transaction_back_in_the_reports(
    client: TestClient, session: Session, imported: dict[str, str]
) -> None:
    purchase = session.scalars(
        select(Transaction).where(Transaction.bank_type == "Compra no débito").limit(1)
    ).one()

    assert set_category(client, purchase, imported["Repasse"])["exclude_from_reports"] is True
    cleared = set_category(client, purchase, None)

    assert cleared["category_id"] is None
    assert cleared["exclude_from_reports"] is False


def test_bill_payment_without_category_stays_out_of_the_reports(
    client: TestClient, session: Session, imported: dict[str, str]
) -> None:
    """Senão os R$ 794,63 da fatura virariam gasto em dobro (as compras já estão no cartão)."""
    bill = session.scalars(
        select(Transaction).where(Transaction.bank_type == "Pagamento de fatura")
    ).one()

    assert set_category(client, bill, None)["exclude_from_reports"] is True


def test_category_color_and_kind_edited_by_the_user_survive_the_seed(session: Session) -> None:
    seed_defaults(session)
    categories = {c.name: c for c in session.scalars(select(Category))}
    categories["Delivery"].color = "tag-12"
    categories["Repasse"].kind = "expense"
    session.commit()

    seed_defaults(session)  # próxima inicialização

    session.expire_all()
    assert categories["Delivery"].color == "tag-12"
    assert categories["Delivery"].kind == "expense"
    assert categories["Repasse"].kind == "expense"


def test_a_choice_equal_to_the_suggestion_is_still_recorded_as_the_users(
    client: TestClient, session: Session
) -> None:
    seed_defaults(session)
    account = Account(name="Conta", type="checking", institution="nubank")
    session.add(account)
    session.commit()
    suggested = build_preview(session, account, STATEMENT).rows[0].category_id

    confirm_import(session, account, "extrato.csv", STATEMENT, {0: uuid.UUID(suggested)})

    chosen = session.scalars(
        select(Transaction).where(Transaction.category_chosen_by_user.is_(True))
    ).one()
    assert str(chosen.category_id) == suggested
