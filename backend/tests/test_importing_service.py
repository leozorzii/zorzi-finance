import uuid
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.importers.base import ImportFileError
from app.models import Account, Category, ImportLog, Transaction
from app.seed import seed_defaults
from app.services.importing import build_preview, confirm_import, undo_import

FIXTURE = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()


@pytest.fixture
def card(session: Session) -> Account:
    seed_defaults(session)
    account = Account(
        name="Nubank Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
    )
    session.add(account)
    session.commit()
    return account


def category_id(session: Session, name: str) -> str:
    return str(session.scalars(select(Category.id).where(Category.name == name)).one())


def count(session: Session, model) -> int:
    return session.scalar(select(func.count()).select_from(model))


def test_preview_saves_nothing(session: Session, card: Account) -> None:
    build_preview(session, card, FIXTURE)

    assert count(session, Transaction) == 0
    assert count(session, ImportLog) == 0


def test_preview_applies_effective_date_and_initial_rules(session: Session, card: Account) -> None:
    preview = build_preview(session, card, FIXTURE)
    first = preview.rows[0]  # Uber de 26/01 com fechamento dia 3 e vencimento dia 10

    assert preview.format == "nubank_card"
    assert len(preview.rows) == 11
    assert str(first.effective_date) == "2025-02-10"
    assert first.category_id == category_id(session, "Transporte por app")
    assert first.needs_review is False


def test_uncategorized_rows_go_to_fallback_and_need_review(session: Session, card: Account) -> None:
    preview = build_preview(session, card, FIXTURE)
    store = next(r for r in preview.rows if r.parsed.description == "Pg *Loja Exemplo")

    assert store.category_id == category_id(session, "Outros")
    assert store.needs_review is True


def test_bill_payment_is_excluded_and_not_in_review_queue(session: Session, card: Account) -> None:
    preview = build_preview(session, card, FIXTURE)
    payment = next(r for r in preview.rows if r.parsed.is_bill_payment)

    assert payment.category_id == category_id(session, "Transferência interna")
    assert payment.needs_review is False


def test_confirm_saves_rows_and_creates_import_log(session: Session, card: Account) -> None:
    result = confirm_import(session, card, "fatura.csv", FIXTURE, {})

    assert result.log is not None
    assert result.imported == 11
    assert count(session, Transaction) == 11
    log = session.get(ImportLog, result.log.id)
    assert log.transaction_count == 11
    assert log.format == "nubank_card"
    assert log.total_credit == Decimal("500.00")  # o pagamento da fatura
    assert log.total_debit == Decimal("424.50")  # soma das compras, em valor positivo


def test_confirmed_transactions_follow_money_conventions(session: Session, card: Account) -> None:
    confirm_import(session, card, "fatura.csv", FIXTURE, {})

    payment = session.scalars(
        select(Transaction).where(Transaction.description == "Pagamento recebido")
    ).one()
    installment = session.scalars(
        select(Transaction).where(Transaction.description == "Papelaria Alfa")
    ).one()

    assert payment.amount == Decimal("500.00")
    assert payment.type == "credit"
    assert payment.exclude_from_reports is True
    assert installment.amount == Decimal("-75.50")
    assert (installment.installment_number, installment.total_installments) == (3, 4)
    assert installment.raw_data["title"] == "Papelaria Alfa - Parcela 3/4"
    assert installment.import_id is not None
    assert installment.source == "csv"


def test_reimporting_same_file_creates_nothing(session: Session, card: Account) -> None:
    confirm_import(session, card, "fatura.csv", FIXTURE, {})
    again = confirm_import(session, card, "fatura.csv", FIXTURE, {})

    assert again.log is None
    assert again.imported == 0
    assert again.skipped_duplicates == 11
    assert count(session, Transaction) == 11
    assert count(session, ImportLog) == 1


def test_preview_marks_already_imported_rows_as_duplicates(session: Session, card: Account) -> None:
    confirm_import(session, card, "fatura.csv", FIXTURE, {})

    preview = build_preview(session, card, FIXTURE)

    assert all(row.status == "duplicate" for row in preview.rows)


def test_two_identical_purchases_on_same_day_are_both_kept(session: Session, card: Account) -> None:
    confirm_import(session, card, "fatura.csv", FIXTURE, {})

    same_day = session.scalars(
        select(Transaction).where(Transaction.amount == Decimal("-11.05"))
    ).all()

    assert len(same_day) == 2


def test_category_override_from_preview_is_applied(session: Session, card: Account) -> None:
    subscriptions = uuid.UUID(category_id(session, "Assinaturas"))

    confirm_import(session, card, "fatura.csv", FIXTURE, {7: subscriptions})  # "Pg *Loja Exemplo"

    saved = session.scalars(
        select(Transaction).where(Transaction.description == "Pg *Loja Exemplo")
    ).one()
    assert saved.category_id == subscriptions


def test_unknown_category_override_is_rejected_and_saves_nothing(
    session: Session, card: Account
) -> None:
    with pytest.raises(ImportFileError):
        confirm_import(session, card, "fatura.csv", FIXTURE, {0: uuid.uuid4()})

    assert count(session, Transaction) == 0


def test_card_file_into_checking_account_is_rejected(session: Session, card: Account) -> None:
    checking = Account(name="Conta", type="checking", institution="nubank")
    session.add(checking)
    session.commit()

    with pytest.raises(ImportFileError, match="não corresponde"):
        build_preview(session, checking, FIXTURE)


def test_undo_import_removes_its_transactions_and_log(session: Session, card: Account) -> None:
    result = confirm_import(session, card, "fatura.csv", FIXTURE, {})

    removed = undo_import(session, result.log.id)

    assert removed == 11
    assert count(session, Transaction) == 0
    assert count(session, ImportLog) == 0


def test_undo_then_reimport_works(session: Session, card: Account) -> None:
    first = confirm_import(session, card, "fatura.csv", FIXTURE, {})
    undo_import(session, first.log.id)

    again = confirm_import(session, card, "fatura.csv", FIXTURE, {})

    assert again.imported == 11


def test_undo_keeps_transactions_from_other_imports(session: Session, card: Account) -> None:
    first = confirm_import(session, card, "a.csv", FIXTURE, {})
    other = b'date,title,amount\n2025-03-01,Loja Nova,"20,00"\n'
    confirm_import(session, card, "b.csv", other, {})

    undo_import(session, first.log.id)

    assert count(session, Transaction) == 1


def test_undo_unknown_import_raises(session: Session, card: Account) -> None:
    with pytest.raises(LookupError):
        undo_import(session, uuid.uuid4())
