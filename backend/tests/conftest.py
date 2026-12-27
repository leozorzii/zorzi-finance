"""Fixtures compartilhadas.

Por padrão os testes usam SQLite em memória. Para rodar a mesma suíte no Postgres, aponte
TEST_DATABASE_URL para um banco descartável cujo nome contenha "test":

    $env:TEST_DATABASE_URL = "postgresql+psycopg://postgres:test@127.0.0.1:5432/zorzi_test"
    uv run pytest
"""

import os
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, make_url, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401  (registra as tabelas em Base.metadata)
from app.core.database import Base, enable_sqlite_foreign_keys, get_session, make_engine
from app.main import app
from app.services import cdi_rates, passwords

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")
PRODUCTION_SCRYPT_N = passwords.SCRYPT_N  # guardado antes de qualquer teste baratear o custo


@pytest.fixture(autouse=True)
def cheap_scrypt(monkeypatch: pytest.MonkeyPatch) -> None:
    """O custo real (128 MiB por senha) deixaria a suíte lenta."""
    monkeypatch.setattr(passwords, "SCRYPT_N", 2**4)


@pytest.fixture(autouse=True)
def no_network(monkeypatch: pytest.MonkeyPatch) -> None:
    """Teste nenhum consulta o Banco Central de verdade."""

    def refuse(*_args, **_kwargs):
        raise AssertionError("o teste tentou usar a rede")

    monkeypatch.setattr(cdi_rates, "urlopen", refuse)


@pytest.fixture(scope="session")
def postgres_engine() -> Iterator[Engine | None]:
    """Cria as tabelas uma vez só; cada teste limpa os dados (ver `_truncate_all`)."""
    if not TEST_DATABASE_URL:
        yield None
        return
    # Trava de segurança: a suíte apaga tudo o que houver no banco.
    if "test" not in (make_url(TEST_DATABASE_URL).database or ""):
        raise RuntimeError('TEST_DATABASE_URL precisa apontar para um banco com "test" no nome.')
    engine = make_engine(TEST_DATABASE_URL)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


def _truncate_all(engine: Engine) -> None:
    tables = ", ".join(f'"{table.name}"' for table in Base.metadata.sorted_tables)
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE {tables} CASCADE"))


@pytest.fixture
def engine(postgres_engine: Engine | None) -> Iterator[Engine]:
    """Banco limpo a cada teste.

    No SQLite, StaticPool mantém uma única conexão: sem isso, cada conexão enxergaria um banco
    em memória vazio e diferente.
    """
    if postgres_engine is not None:
        _truncate_all(postgres_engine)
        yield postgres_engine
        return
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    enable_sqlite_foreign_keys(engine)
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def concurrent_engine(postgres_engine: Engine | None, tmp_path: Path) -> Iterator[Engine]:
    """Banco que aceita várias conexões ao mesmo tempo, para testar requisições simultâneas.

    O SQLite em memória tem uma conexão só; aqui ele vira um arquivo temporário.
    """
    if postgres_engine is not None:
        _truncate_all(postgres_engine)
        yield postgres_engine
        return
    engine = make_engine(f"sqlite:///{(tmp_path / 'concurrent.db').as_posix()}")
    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture
def session(engine: Engine) -> Iterator[Session]:
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        yield session


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_session] = lambda: session
    # Sem `with`: não dispara o lifespan, que mexeria no banco real em vez do banco de teste.
    yield TestClient(app)
    app.dependency_overrides.clear()
