"""Taxas do CDI: busca na API SGS do Banco Central e cache no banco.

Só as datas que faltam são pedidas. O começo do que já foi pedido fica em `CdiCoverage`; o fim é a
última taxa guardada, nunca "hoje", porque o Banco Central publica a taxa de um dia depois dele.
"""

import json
from collections.abc import Callable
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import CdiCoverage, CdiRate

DAILY = 12  # CDI em % ao dia: é o que capitaliza
ANNUAL = 4389  # CDI em % ao ano, base 252: só para mostrar

URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{series}/dados?{query}"
TIMEOUT_SECONDS = 10
# O SGS recusa janelas de mais de 10 anos nas séries diárias.
WINDOW = timedelta(days=3600)
# Uma resposta vazia (fim de semana, feriado, taxa ainda não publicada) não é pedida de novo logo.
RETRY_AFTER = timedelta(hours=1)

Fetcher = Callable[[int, date, date], list[tuple[date, Decimal]]]

_empty_answers: dict[tuple[int, date, date], datetime] = {}


class RatesUnavailable(Exception):
    """O Banco Central não respondeu como esperado."""


def fetch_sgs(series: int, start: date, end: date) -> list[tuple[date, Decimal]]:
    query = urlencode(
        {
            "formato": "json",
            "dataInicial": f"{start:%d/%m/%Y}",
            "dataFinal": f"{end:%d/%m/%Y}",
        }
    )
    request = Request(
        URL.format(series=series, query=query),
        headers={"Accept": "application/json", "User-Agent": "zorzi-finance"},
    )
    try:
        with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            body = json.loads(response.read())
        return [
            (datetime.strptime(item["data"], "%d/%m/%Y").date(), Decimal(item["valor"]))
            for item in body
        ]
    except HTTPError as error:
        # Só este 404 quer dizer "sem valores no período". Outro (proxy, manutenção) marcaria o
        # trecho como coberto sem ter taxa nenhuma.
        if error.code == 404:
            try:
                if b"Value(s) not found" in error.read():
                    return []
            except (OSError, HTTPException) as read_error:
                raise RatesUnavailable(type(read_error).__name__) from read_error
        raise RatesUnavailable(f"HTTP {error.code}") from error
    except (OSError, HTTPException, ValueError, KeyError, TypeError, InvalidOperation) as error:
        raise RatesUnavailable(type(error).__name__) from error


def stored_rates(session: Session, series: int) -> list[tuple[date, Decimal]]:
    rows = session.execute(
        select(CdiRate.date, CdiRate.value).where(CdiRate.series == series).order_by(CdiRate.date)
    )
    return [(row.date, row.value) for row in rows]


def latest_rate(session: Session, series: int) -> CdiRate | None:
    return session.scalar(
        select(CdiRate).where(CdiRate.series == series).order_by(CdiRate.date.desc()).limit(1)
    )


def covered_from(session: Session, series: int) -> date | None:
    coverage = session.get(CdiCoverage, series)
    return coverage.covered_from if coverage else None


def forget_attempts() -> None:
    _empty_answers.clear()


def missing_ranges(
    session: Session, series: int, since: date, today: date
) -> list[tuple[date, date]]:
    start = covered_from(session, series)
    if start is None:
        return [(since, today)]
    ranges = []
    if since < start:
        ranges.append((since, start - timedelta(days=1)))
    last = session.scalar(select(func.max(CdiRate.date)).where(CdiRate.series == series))
    # A taxa de hoje só sai amanhã: com a de ontem guardada, não há o que buscar.
    if last is None or last < today - timedelta(days=1):
        ranges.append((last + timedelta(days=1) if last else start, today))
    return ranges


def _fetch_in_windows(fetch: Fetcher, series: int, start: date, end: date):
    rows = []
    while start <= end:
        stop = min(end, start + WINDOW)
        rows += fetch(series, start, stop)
        start = stop + timedelta(days=1)
    return rows


def refresh(session: Session, fetch: Fetcher, *, since: date, now: datetime) -> None:
    """Completa o cache das duas séries desde `since`. Levanta `RatesUnavailable` sem gravar pela
    metade: cada trecho que falta só entra inteiro."""
    for series in (DAILY, ANNUAL):
        for start, end in missing_ranges(session, series, since, now.date()):
            asked = _empty_answers.get((series, start, end))
            if asked and now - asked < RETRY_AFTER:
                continue
            rows = _fetch_in_windows(fetch, series, start, end)
            if not rows:
                _empty_answers[(series, start, end)] = now
            _store(session, series, start, rows)


def _store(session: Session, series: int, start: date, rows: list[tuple[date, Decimal]]) -> None:
    try:
        for day, rate in rows:
            session.merge(CdiRate(series=series, date=day, value=rate))
        coverage = session.get(CdiCoverage, series)
        if coverage is None:
            session.add(CdiCoverage(series=series, covered_from=start))
        elif start < coverage.covered_from:
            coverage.covered_from = start
        session.commit()
    except IntegrityError:
        session.rollback()  # outra atualização gravou o mesmo trecho agora há pouco
