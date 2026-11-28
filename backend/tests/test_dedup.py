import uuid
from datetime import date
from decimal import Decimal

from app.importers.base import ParsedTransaction
from app.services.dedup import build_dedup_hashes

ACCOUNT = uuid.UUID("00000000-0000-0000-0000-000000000001")


def row(title: str = "Loja X", amount: str = "-10.00", day: int = 1) -> ParsedTransaction:
    return ParsedTransaction(
        date=date(2025, 1, day),
        description=title,
        original_title=title,
        amount=Decimal(amount),
        type="debit",
        raw_data={},
    )


def test_same_input_gives_same_hashes() -> None:
    assert build_dedup_hashes(ACCOUNT, [row()]) == build_dedup_hashes(ACCOUNT, [row()])


def test_identical_rows_on_same_day_get_different_hashes_by_occurrence() -> None:
    first, second = build_dedup_hashes(ACCOUNT, [row(), row()])

    assert first != second


def test_reimporting_same_file_produces_same_hashes() -> None:
    rows = [row(), row(), row(day=2)]

    assert build_dedup_hashes(ACCOUNT, rows) == build_dedup_hashes(ACCOUNT, rows)


def test_description_is_normalized_before_hashing() -> None:
    a = build_dedup_hashes(ACCOUNT, [row("Loja  Atenção")])
    b = build_dedup_hashes(ACCOUNT, [row("LOJA ATENCAO")])

    assert a == b


def test_different_account_amount_or_date_changes_hash() -> None:
    base = build_dedup_hashes(ACCOUNT, [row()])[0]

    assert build_dedup_hashes(uuid.uuid4(), [row()])[0] != base
    assert build_dedup_hashes(ACCOUNT, [row(amount="-10.01")])[0] != base
    assert build_dedup_hashes(ACCOUNT, [row(day=2)])[0] != base


def test_hash_fits_the_dedup_hash_column() -> None:
    (value,) = build_dedup_hashes(ACCOUNT, [row()])

    assert len(value) == 64
