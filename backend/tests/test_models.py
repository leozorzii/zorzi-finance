import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Account, ImportLog, Transaction


def make_account(session: Session, **overrides) -> Account:
    data = {
        "name": "Nubank Cartão",
        "type": "credit_card",
        "institution": "nubank",
        "closing_day": 3,
        "due_day": 10,
    }
    data.update(overrides)
    account = Account(**data)
    session.add(account)
    session.commit()
    return account


def make_transaction(account: Account, **overrides) -> Transaction:
    data = {
        "account_id": account.id,
        "description": "Loja Teste",
        "amount": Decimal("-144.90"),
        "date": date(2026, 1, 5),
        "effective_date": date(2026, 2, 10),
        "type": "debit",
        "source": "csv",
        "dedup_hash": "hash-1",
    }
    data.update(overrides)
    return Transaction(**data)


def test_transaction_amount_round_trips_as_exact_decimal(session: Session) -> None:
    account = make_account(session)
    session.add_all(
        [
            make_transaction(account, amount=Decimal("-144.90"), dedup_hash="a"),
            make_transaction(account, amount=Decimal("1108.96"), type="credit", dedup_hash="b"),
        ]
    )
    session.commit()
    session.expire_all()

    amounts = set(session.scalars(select(Transaction.amount)))

    assert amounts == {Decimal("-144.90"), Decimal("1108.96")}
    assert all(isinstance(a, Decimal) for a in amounts)


def test_duplicate_dedup_hash_in_same_account_is_rejected(session: Session) -> None:
    account = make_account(session)
    session.add(make_transaction(account))
    session.commit()

    session.add(make_transaction(account))
    with pytest.raises(IntegrityError):
        session.commit()


def test_same_dedup_hash_in_different_accounts_is_allowed(session: Session) -> None:
    card = make_account(session)
    checking = make_account(
        session,
        name="Inter Conta",
        type="checking",
        institution="inter",
        closing_day=None,
        due_day=None,
    )
    session.add_all([make_transaction(card), make_transaction(checking)])

    session.commit()


def test_debit_with_positive_amount_is_rejected(session: Session) -> None:
    account = make_account(session)
    session.add(make_transaction(account, amount=Decimal("10.00"), type="debit"))

    with pytest.raises(IntegrityError):
        session.commit()


def test_credit_card_without_closing_and_due_day_is_rejected(session: Session) -> None:
    session.add(Account(name="Cartão", type="credit_card", institution="nubank"))

    with pytest.raises(IntegrityError):
        session.commit()


def test_unknown_account_is_rejected_by_foreign_key(session: Session) -> None:
    orphan = Transaction(
        account_id=uuid.uuid4(),  # conta inexistente
        description="Órfã",
        amount=Decimal("-1.00"),
        date=date(2026, 1, 1),
        effective_date=date(2026, 1, 1),
        type="debit",
        source="manual",
        dedup_hash="x",
    )
    session.add(orphan)

    with pytest.raises(IntegrityError):
        session.commit()


def test_import_log_groups_its_transactions(session: Session) -> None:
    account = make_account(session)
    log = ImportLog(
        account_id=account.id, filename="fatura.csv", format="nubank_card", transaction_count=2
    )
    session.add(log)
    session.commit()
    session.add_all(
        [
            make_transaction(account, import_id=log.id, dedup_hash="a"),
            make_transaction(account, import_id=log.id, dedup_hash="b"),
            make_transaction(account, dedup_hash="manual"),
        ]
    )
    session.commit()

    from_import = session.scalars(select(Transaction).where(Transaction.import_id == log.id)).all()

    assert len(from_import) == 2
    assert len(log.transactions) == 2
