from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401  (registra as tabelas em Base.metadata)
from app.core.database import Base, enable_sqlite_foreign_keys, get_session
from app.main import app


@pytest.fixture
def engine() -> Iterator[Engine]:
    """Banco SQLite em memória, novo a cada teste.

    StaticPool mantém uma única conexão, senão cada conexão enxergaria um banco vazio diferente.
    """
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
def session(engine: Engine) -> Iterator[Session]:
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        yield session


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_session] = lambda: session
    # Sem `with`: não dispara o lifespan, que mexeria no banco real em vez do banco de teste.
    yield TestClient(app)
    app.dependency_overrides.clear()
