"""Utilitários de texto compartilhados (dedup, motor de regras, busca)."""

import unicodedata


def strip_accents(value: str) -> str:
    """Tira os acentos e mantém a caixa: 'Atenção' -> 'Atencao'."""
    decomposed = unicodedata.normalize("NFKD", value)
    return "".join(char for char in decomposed if not unicodedata.combining(char))


def normalize_text(value: str) -> str:
    """Maiúsculas, sem acentos e com espaços colapsados: 'Atenção  à' -> 'ATENCAO A'."""
    return " ".join(strip_accents(value).upper().split())


def build_search_text(*fields: str | None) -> str:
    """Texto pronto para busca: um campo normalizado por linha.

    A quebra de linha separa os campos: como a busca normalizada nunca contém quebra de linha,
    ela não casa com o fim de um campo emendado no começo do outro.
    """
    return "\n".join(normalize_text(field) for field in fields if field)
