"""Detecção do formato pelo conteúdo (cabeçalho), nunca pelo nome do arquivo."""

from app.importers import nubank_card
from app.importers.base import ParsedTransaction, UnknownFormatError

NUBANK_CARD = "nubank_card"

_UNKNOWN = "Formato não reconhecido. Formatos aceitos: fatura do cartão Nubank (CSV)."


def decode(content: bytes) -> str:
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise UnknownFormatError("Formato não reconhecido: o arquivo não está em UTF-8.") from None


def detect_format(content: bytes) -> str:
    text = decode(content)
    if nubank_card.has_nubank_card_header(text):
        return NUBANK_CARD
    raise UnknownFormatError(_UNKNOWN)


def parse_file(content: bytes) -> tuple[str, list[ParsedTransaction]]:
    """Detecta o formato e devolve (nome do formato, lançamentos normalizados)."""
    fmt = detect_format(content)
    return fmt, nubank_card.parse(decode(content))
