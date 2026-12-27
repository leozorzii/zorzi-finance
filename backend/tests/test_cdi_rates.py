"""Cache das taxas do SGS. Nenhum teste usa a rede: o buscador é sempre falso."""

import io
from datetime import date, datetime, timedelta
from decimal import Decimal
from http.client import HTTPMessage
from urllib.error import HTTPError, URLError

import pytest
from sqlalchemy.orm import Session

from app.services import cdi_rates
from app.services.cdi_rates import ANNUAL, DAILY, RatesUnavailable

D = Decimal
NOW = datetime(2026, 3, 11, 12, 0)
TODAY = NOW.date()


class FakeSgs:
    """Uma taxa por dia de semana, publicada só até `published`."""

    def __init__(self, published: date = date(2026, 3, 10)) -> None:
        self.published = published
        self.calls: list[tuple[int, date, date]] = []

    def __call__(self, series: int, start: date, end: date):
        self.calls.append((series, start, end))
        days = (start + timedelta(n) for n in range((end - start).days + 1))
        return [(d, D("0.05")) for d in days if d.weekday() < 5 and d <= self.published]


@pytest.fixture(autouse=True)
def forget_attempts():
    cdi_rates.forget_attempts()


def ranges(fake: FakeSgs, series: int = DAILY) -> list[tuple[date, date]]:
    return [(start, end) for called, start, end in fake.calls if called == series]


def test_first_refresh_fetches_both_series_and_stores_them(session: Session):
    fake = FakeSgs()
    cdi_rates.refresh(session, fake, since=date(2026, 3, 2), now=NOW)

    assert ranges(fake) == [(date(2026, 3, 2), TODAY)]
    assert ranges(fake, ANNUAL) == [(date(2026, 3, 2), TODAY)]
    rates = cdi_rates.stored_rates(session, DAILY)
    assert (rates[0], rates[-1][0]) == ((date(2026, 3, 2), D("0.05")), date(2026, 3, 10))
    assert cdi_rates.covered_from(session, DAILY) == date(2026, 3, 2)


def test_nothing_is_fetched_when_yesterday_is_cached(session: Session):
    cdi_rates.refresh(session, FakeSgs(), since=date(2026, 3, 2), now=NOW)
    again = FakeSgs()
    cdi_rates.refresh(session, again, since=date(2026, 3, 2), now=NOW)
    assert again.calls == []


def test_only_the_missing_dates_are_fetched_on_both_sides(session: Session):
    cdi_rates.refresh(session, FakeSgs(), since=date(2026, 3, 2), now=NOW)
    later = FakeSgs(published=date(2026, 3, 17))
    cdi_rates.refresh(session, later, since=date(2026, 2, 2), now=datetime(2026, 3, 18, 9))

    assert ranges(later) == [
        (date(2026, 2, 2), date(2026, 3, 1)),
        (date(2026, 3, 11), date(2026, 3, 18)),
    ]


def test_weekend_at_the_start_is_not_fetched_again(session: Session):
    cdi_rates.refresh(session, FakeSgs(), since=date(2026, 2, 28), now=NOW)  # sábado
    again = FakeSgs()
    cdi_rates.refresh(session, again, since=date(2026, 2, 28), now=NOW)
    assert again.calls == []


def test_an_empty_answer_is_not_asked_again_for_an_hour(session: Session):
    fake = FakeSgs(published=date(2026, 3, 6))
    cdi_rates.refresh(session, fake, since=date(2026, 3, 2), now=NOW)
    cdi_rates.refresh(session, fake, since=date(2026, 3, 2), now=NOW + timedelta(minutes=1))
    assert len(ranges(fake)) == 2  # a primeira busca e uma tentativa da cauda
    cdi_rates.refresh(session, fake, since=date(2026, 3, 2), now=NOW + timedelta(minutes=30))
    assert len(ranges(fake)) == 2
    cdi_rates.refresh(session, fake, since=date(2026, 3, 2), now=NOW + timedelta(hours=2))
    assert len(ranges(fake)) == 3


def test_long_periods_are_split_in_windows(session: Session):
    fake = FakeSgs()
    cdi_rates.refresh(session, fake, since=date(2004, 1, 5), now=NOW)
    windows = ranges(fake)
    assert len(windows) == 3
    assert all((end - start).days < 3653 for start, end in windows)
    assert (windows[0][0], windows[-1][1]) == (date(2004, 1, 5), TODAY)


def test_unavailability_keeps_what_was_cached(session: Session):
    cdi_rates.refresh(session, FakeSgs(), since=date(2026, 3, 2), now=NOW)

    def down(*_args):
        raise RatesUnavailable("fora")

    with pytest.raises(RatesUnavailable):
        cdi_rates.refresh(session, down, since=date(2026, 2, 2), now=NOW)
    assert cdi_rates.stored_rates(session, DAILY)[-1][0] == date(2026, 3, 10)
    assert cdi_rates.covered_from(session, DAILY) == date(2026, 3, 2)


def answer(monkeypatch: pytest.MonkeyPatch, result: bytes | Exception) -> list[str]:
    asked = []

    def fake_urlopen(request, timeout):
        asked.append(request.full_url)
        if isinstance(result, Exception):
            raise result
        return io.BytesIO(result)

    monkeypatch.setattr(cdi_rates, "urlopen", fake_urlopen)
    return asked


def test_fetch_reads_the_sgs_format_as_decimal(monkeypatch: pytest.MonkeyPatch):
    asked = answer(monkeypatch, b'[{"data":"02/03/2026","valor":"0.055131"}]')
    assert cdi_rates.fetch_sgs(DAILY, date(2026, 3, 2), TODAY) == [
        (date(2026, 3, 2), D("0.055131"))
    ]
    assert asked == [
        "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados"
        "?formato=json&dataInicial=02%2F03%2F2026&dataFinal=11%2F03%2F2026"
    ]


def test_no_values_in_the_period_is_an_empty_list(monkeypatch: pytest.MonkeyPatch):
    body = io.BytesIO(b'{"erro":{"statusCode":404,"detail":"Value(s) not found"}}')
    answer(monkeypatch, HTTPError("url", 404, "Not Found", {}, body))
    assert cdi_rates.fetch_sgs(DAILY, TODAY, TODAY) == []


def test_timeout_reading_a_404_becomes_unavailable(monkeypatch: pytest.MonkeyPatch):
    class SlowBody(io.BytesIO):
        def read(self, size=-1):
            raise TimeoutError

    answer(monkeypatch, HTTPError("url", 404, "Not Found", HTTPMessage(), SlowBody()))
    with pytest.raises(RatesUnavailable):
        cdi_rates.fetch_sgs(DAILY, TODAY, TODAY)


@pytest.mark.parametrize(
    "result",
    [
        URLError("sem internet"),
        TimeoutError(),
        HTTPError("url", 502, "Bad Gateway", {}, None),
        HTTPError("url", 404, "Not Found", {}, io.BytesIO(b"<html>fora do ar</html>")),
        b"<html>manutencao</html>",
        b'{"error":"x"}',
        b'[{"data":"ontem","valor":"1"}]',
        b'[{"data":"02/03/2026","valor":"abc"}]',
    ],
)
def test_failures_become_unavailable(monkeypatch: pytest.MonkeyPatch, result):
    answer(monkeypatch, result)
    with pytest.raises(RatesUnavailable):
        cdi_rates.fetch_sgs(DAILY, TODAY, TODAY)
