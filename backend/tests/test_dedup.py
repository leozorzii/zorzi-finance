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


def test_external_id_is_the_identity_when_present() -> None:
    first = ParsedTransaction(**{**row().__dict__, "external_id": "abc"})
    # Mesmo identificador, outra data/valor/descrição: continua sendo o mesmo lançamento.
    changed = ParsedTransaction(**{**row("Outra", "-99.00", day=20).__dict__, "external_id": "abc"})

    assert build_dedup_hashes(ACCOUNT, [first]) == build_dedup_hashes(ACCOUNT, [changed])


def test_rows_with_same_content_but_different_external_ids_are_distinct() -> None:
    a = ParsedTransaction(**{**row().__dict__, "external_id": "id-a"})
    b = ParsedTransaction(**{**row().__dict__, "external_id": "id-b"})

    first, second = build_dedup_hashes(ACCOUNT, [a, b])

    assert first != second


def test_external_id_hash_depends_on_the_account() -> None:
    a = ParsedTransaction(**{**row().__dict__, "external_id": "id-a"})
    other = uuid.UUID("00000000-0000-0000-0000-000000000002")

    assert build_dedup_hashes(ACCOUNT, [a]) != build_dedup_hashes(other, [a])


def test_external_id_hash_does_not_collide_with_content_hash() -> None:
    plain = row()
    with_id = ParsedTransaction(**{**plain.__dict__, "external_id": "x"})

    assert build_dedup_hashes(ACCOUNT, [plain]) != build_dedup_hashes(ACCOUNT, [with_id])
