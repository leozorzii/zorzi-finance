"""Utilitários de texto compartilhados (dedup, motor de regras)."""

import unicodedata


def normalize_text(value: str) -> str:
    """Maiúsculas, sem acentos e com espaços colapsados: 'Atenção  à' -> 'ATENCAO A'."""
    decomposed = unicodedata.normalize("NFKD", value)
    without_accents = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(without_accents.upper().split())
