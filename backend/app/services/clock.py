"""Que dia é hoje para o usuário (e não para o servidor, que pode estar em UTC)."""

from datetime import UTC, date, datetime
from zoneinfo import ZoneInfo

SAO_PAULO = ZoneInfo("America/Sao_Paulo")


def today_in_sao_paulo(now: datetime | None = None) -> date:
    return (now or datetime.now(SAO_PAULO)).astimezone(SAO_PAULO).date()


def get_today() -> date:
    """Dependência do FastAPI: os testes a trocam por um dia fixo."""
    return today_in_sao_paulo()


def as_utc(value: datetime) -> datetime:
    """Timestamp do banco em UTC: o SQLite devolve sem fuso, e tudo é gravado em UTC."""
    return value.astimezone(UTC) if value.tzinfo else value.replace(tzinfo=UTC)
