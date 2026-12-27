from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR
from app.core.database import get_session, make_engine
from app.main import app


def test_health_returns_ok(client: TestClient) -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_ready_needs_every_migration_applied(client: TestClient, session: Session) -> None:
    session.execute(text("DROP TABLE IF EXISTS alembic_version"))
    session.commit()

    without_migrations = client.get("/ready")
    assert without_migrations.status_code == 503
    assert "alembic upgrade head" in without_migrations.json()["detail"]

    session.execute(text("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL)"))
    session.execute(text("INSERT INTO alembic_version VALUES ('0003')"))
    session.commit()
    assert "0003" in client.get("/ready").json()["detail"]

    latest = max(path.name[:4] for path in (BACKEND_DIR / "alembic/versions").glob("*.py"))
    session.execute(text("UPDATE alembic_version SET version_num = :v"), {"v": latest})
    session.commit()
    try:
        response = client.get("/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ready", "migration": latest}
    finally:
        session.execute(text("DROP TABLE alembic_version"))
        session.commit()


def test_ready_reports_an_unreachable_database(tmp_path: Path) -> None:
    nowhere = make_engine(f"sqlite:///{(tmp_path / 'missing' / 'x.db').as_posix()}")
    app.dependency_overrides[get_session] = lambda: Session(nowhere)
    try:
        anonymous = TestClient(app, base_url="https://localhost")
        assert anonymous.get("/health").status_code == 200
        response = anonymous.get("/ready")
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 503
    assert response.json()["detail"] == "Banco de dados indisponível."
