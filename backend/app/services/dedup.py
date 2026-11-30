"""Deduplicação: um hash estável por lançamento, para reimportar sem duplicar."""

import hashlib
import uuid
from collections import Counter
from collections.abc import Sequence

from app.importers.base import ParsedTransaction
from app.services.text import normalize_text


def build_dedup_hashes(account_id: uuid.UUID, rows: Sequence[ParsedTransaction]) -> list[str]:
    """Devolve um hash SHA-256 (hex, 64 chars) por linha, na mesma ordem.

    O hash combina conta, data, descrição normalizada, valor e a *ordem de ocorrência*:
    duas compras idênticas no mesmo dia (ex.: dois Uber de R$ 11,05) recebem ocorrência 1 e 2,
    então são lançamentos distintos, mas reimportar o mesmo arquivo gera os mesmos hashes.

    Se o formato traz um identificador único por lançamento (`external_id`, caso do extrato da
    conta), o hash usa só a conta e esse identificador: reimportar períodos que se sobrepõem
    continua sem duplicar.
    """
    seen: Counter[tuple[str, str, str]] = Counter()
    hashes: list[str] = []
    for row in rows:
        if row.external_id:
            # O banco já dá uma identidade única: não depende de data, valor nem de ordem.
            parts = ["external_id", str(account_id), row.external_id]
            hashes.append(hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest())
            continue
        key = (row.date.isoformat(), normalize_text(row.original_title), f"{row.amount:.2f}")
        seen[key] += 1
        parts = [str(account_id), *key, str(seen[key])]
        hashes.append(hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest())
    return hashes
