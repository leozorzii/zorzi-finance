"""Conexão com o banco (síncrona), base declarativa e sessão por requisição."""

from collections.abc import Iterator

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import DEFAULT_DB_PATH, settings


class Base(DeclarativeBase):
    """Classe base de todos os modelos."""


def enable_sqlite_foreign_keys(engine: Engine) -> None:
    """SQLite ignora FKs por padrão; liga a checagem em cada conexão (Postgres já faz)."""

    @event.listens_for(engine, "connect")
    def _set_pragma(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def make_engine(url: str) -> Engine:
    if url.startswith("sqlite") and url.endswith(DEFAULT_DB_PATH.as_posix()):
        DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    # Sem os parâmetros nas mensagens de erro: eles iriam para o log (hashes, descrições, valores).
    engine = create_engine(url, hide_parameters=True)
    if engine.dialect.name == "sqlite":
        enable_sqlite_foreign_keys(engine)
    return engine


engine = make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """Dependência do FastAPI: uma sessão por requisição."""
    with SessionLocal() as session:
        yield session
