"""Conferências do `scripts/start.ps1`. Só bancos temporários."""

from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import insert

from alembic import command
from app import preflight
from app.core.config import settings
from app.core.database import make_engine
from app.models import User
from tests.test_migrations import BACKEND

ORIGIN = "http://localhost:5173"


@pytest.fixture(autouse=True)
def database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "finance.db"
    monkeypatch.setattr(settings, "database_url", f"sqlite:///{path.as_posix()}")
    monkeypatch.setattr(settings, "app_origins", [ORIGIN])
    return path


def upgrade(revision: str) -> None:
    config = Config()
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    command.upgrade(config, revision)


def add_user() -> None:
    engine = make_engine(settings.database_url)
    with engine.begin() as connection:
        connection.execute(insert(User).values(name="teste", password_hash="x"))
    engine.dispose()


def run(capsys, *origins: str, code: int = 0) -> str:
    argv = [part for origin in origins or (ORIGIN,) for part in ("--origin", origin)]
    assert preflight.main(argv) == code
    return capsys.readouterr().out


def test_missing_database_stops_the_start_and_is_not_created(database, capsys):
    output = run(capsys, code=1)

    assert "ainda não existe" in output
    assert "alembic upgrade head" in output
    assert "create-user" in output
    assert not database.exists()


def test_old_migration_is_reported_and_not_applied(capsys):
    upgrade("0003")

    output = run(capsys)

    assert "migração 0003" in output
    assert "alembic upgrade head" in output
    assert preflight.current_revision() == "0003"


def test_missing_user_is_reported(capsys):
    upgrade("head")

    output = run(capsys)

    assert "create-user" in output
    assert "alembic" not in output


def test_everything_ready_says_nothing(capsys):
    upgrade("head")
    add_user()

    assert run(capsys) == ""


def test_origin_the_api_would_refuse_is_reported(capsys):
    upgrade("head")
    add_user()

    refused = "https://pc.rede.ts.net"

    lines = run(capsys, ORIGIN, refused).splitlines()

    assert lines == [
        f"AVISO: A API vai recusar o login em {refused}: inclua o endereço em APP_ORIGINS "
        "(backend/.env)."
    ]
