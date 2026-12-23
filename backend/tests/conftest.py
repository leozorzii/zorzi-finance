import os
import uuid
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401  (registra as tabelas em Base.metadata)
from app.core.database import Base, enable_sqlite_foreign_keys, get_session
from app.main import app


@pytest.fixture(scope="session")
def postgres() -> Iterator[Engine | None]:
    url = os.getenv("TEST_DATABASE_URL")
    if not url:
        yield None
        return
    db = create_engine(url, hide_parameters=True)
    if db.dialect.name != "postgresql" or not (db.url.database or "").endswith("_test"):
        raise ValueError(
            "TEST_DATABASE_URL deve apontar para um Postgres de teste com sufixo _test."
        )
    schema = "arena_" + uuid.uuid4().hex
    with db.begin() as conn:
        conn.execute(text(f"CREATE SCHEMA {schema}"))
    try:
        with db.begin() as conn:
            conn.execute(text(f"SET LOCAL search_path TO {schema}"))
            Base.metadata.create_all(conn)
        yield db.execution_options(arena_schema=schema)
    finally:
        with db.begin() as conn:
            conn.execute(text(f"DROP SCHEMA {schema} CASCADE"))
        db.dispose()


@pytest.fixture
def engine(postgres) -> Iterator[Engine]:
    """Banco SQLite em memória, novo a cada teste.

    StaticPool mantém uma única conexão, senão cada conexão enxergaria um banco vazio diferente.
    """
    if postgres is not None:
        yield postgres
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
def session(engine: Engine) -> Iterator[Session]:
    if engine.dialect.name == "postgresql":
        schema = engine.get_execution_options()["arena_schema"]
        with engine.connect() as conn:
            tx = conn.begin()
            conn.execute(text(f"SET LOCAL search_path TO {schema}"))
            with Session(
                conn, expire_on_commit=False, join_transaction_mode="create_savepoint"
            ) as session:
                yield session
            tx.rollback()
        return
    with sessionmaker(bind=engine, expire_on_commit=False)() as session:
        yield session


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    app.dependency_overrides[get_session] = lambda: session
    # Sem `with`: não dispara o lifespan, que mexeria no banco real em vez do banco de teste.
    yield TestClient(app)
    app.dependency_overrides.clear()
