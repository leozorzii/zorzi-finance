from pathlib import Path

import pytest

from app.importers.base import UnknownFormatError
from app.importers.detect import NUBANK_CARD, detect_format, parse_file

FIXTURE = Path(__file__).parent / "fixtures" / "nubank_card_sample.csv"


def test_detects_nubank_card_by_header_not_by_filename() -> None:
    content = FIXTURE.read_bytes()

    assert detect_format(content) == NUBANK_CARD


def test_unknown_header_raises_clear_error() -> None:
    with pytest.raises(UnknownFormatError, match="não reconhecido"):
        detect_format(b"foo,bar\n1,2\n")


def test_parse_file_returns_format_and_rows() -> None:
    fmt, rows = parse_file(FIXTURE.read_bytes())

    assert fmt == NUBANK_CARD
    assert len(rows) == 11


def test_non_utf8_bytes_raise_unknown_format() -> None:
    with pytest.raises(UnknownFormatError):
        detect_format(b"\xff\xfe\x00bad")
