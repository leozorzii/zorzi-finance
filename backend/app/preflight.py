"""O que o `scripts/start.ps1` confere antes de subir o app. Só lê e avisa: não migra nada.

Sai com 1 se o banco não existe: a API criaria um arquivo vazio no lugar dele.

    uv run python -m app.preflight --origin http://localhost:5173

Só importe `app.core.config` aqui: criar a conexão do app poderia criar `data/`.
"""

import argparse
from pathlib import Path

from alembic.runtime.migration import MigrationContext
from sqlalchemy import create_engine, inspect, make_url, text
from sqlalchemy.exc import SQLAlchemyError

from app.backup import migrations
from app.core.config import settings

MIGRATE = "uv run alembic upgrade head"
CREATE_USER = "uv run python -m app.auth create-user"


def database_is_missing() -> bool:
    """Conectar num SQLite que não existe criaria um arquivo vazio."""
    url = make_url(settings.database_url)
    return url.get_backend_name() == "sqlite" and not Path(url.database or "").is_file()


def current_revision() -> str | None:
    engine = create_engine(settings.database_url, hide_parameters=True)
    try:
        with engine.connect() as connection:
            return MigrationContext.configure(connection).get_current_revision()
    finally:
        engine.dispose()


def has_user() -> bool:
    engine = create_engine(settings.database_url, hide_parameters=True)
    try:
        with engine.connect() as connection:
            if not inspect(connection).has_table("users"):
                return False
            return connection.execute(text("SELECT 1 FROM users")).first() is not None
    finally:
        engine.dispose()


def database_warnings() -> list[str]:
    if database_is_missing():
        return [
            f"O banco ainda não existe. Em backend/, rode `{MIGRATE}` e depois `{CREATE_USER}`."
        ]
    try:
        warnings = []
        current, expected = current_revision(), migrations().get_current_head()
        if current != expected:
            warnings.append(
                f"O banco está na migração {current or 'nenhuma'}, mas o app espera a {expected}. "
                f"Faça um backup e, em backend/, rode `{MIGRATE}`."
            )
        if not has_user():
            warnings.append(f"Ainda não há usuário. Em backend/, rode `{CREATE_USER}`.")
        return warnings
    except SQLAlchemyError:
        return ["Não consegui ler o banco. Confira o DATABASE_URL em backend/.env."]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.preflight", description="Conferências.")
    parser.add_argument("--origin", action="append", default=[], help="endereço do front")
    args = parser.parse_args(argv)

    warnings = database_warnings()
    warnings += [
        f"A API vai recusar o login em {origin}: inclua o endereço em APP_ORIGINS (backend/.env)."
        for origin in args.origin
        if origin not in settings.app_origins
    ]
    for warning in warnings:
        print(f"AVISO: {warning}")
    return 1 if database_is_missing() else 0


if __name__ == "__main__":
    raise SystemExit(main())
