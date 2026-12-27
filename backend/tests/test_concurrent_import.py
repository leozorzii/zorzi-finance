"""N1g: duas confirmações do mesmo arquivo ao mesmo tempo."""

import threading
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.database import get_session
from app.main import app
from app.models import Account, ImportLog, Transaction
from app.seed import seed_defaults
from app.services import importing
from tests.conftest import BASE_URL, log_in

FIXTURE = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()


@pytest.fixture
def make_session(concurrent_engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=concurrent_engine, expire_on_commit=False)


@pytest.fixture
def card_id(make_session: sessionmaker[Session]):
    with make_session() as session:
        seed_defaults(session)
        card = Account(
            name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
        )
        session.add(card)
        session.commit()
        return card.id


def counts(make_session: sessionmaker[Session]) -> tuple[int, int]:
    with make_session() as session:
        return (
            session.scalar(select(func.count()).select_from(Transaction)),
            session.scalar(select(func.count()).select_from(ImportLog)),
        )


def test_two_simultaneous_confirmations_import_only_once(
    make_session: sessionmaker[Session], card_id, monkeypatch: pytest.MonkeyPatch
) -> None:
    """As duas requisições montam a prévia antes de qualquer uma gravar: o pior caso."""
    original = importing.build_preview
    both_ready = threading.Barrier(2, timeout=10)
    first_call = threading.local()

    def preview_then_wait(*args, **kwargs):
        preview = original(*args, **kwargs)
        if not getattr(first_call, "done", False):
            first_call.done = True
            both_ready.wait()
        return preview

    monkeypatch.setattr(importing, "build_preview", preview_then_wait)

    def override():
        with make_session() as session:
            yield session

    app.dependency_overrides[get_session] = override
    monkeypatch.setitem(app.state._state, "session_factory", make_session)
    with make_session() as session:
        cookie = {"Cookie": f"{settings.session_cookie_name}={log_in(session)}"}
    responses = []

    def confirm() -> None:
        responses.append(
            TestClient(app, base_url=BASE_URL, raise_server_exceptions=False).post(
                "/imports",
                headers=cookie,
                data={"account_id": str(card_id)},
                files={"file": ("fatura.csv", FIXTURE, "text/csv")},
            )
        )

    try:
        threads = [threading.Thread(target=confirm) for _ in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=30)
    finally:
        app.dependency_overrides.clear()

    assert [r.status_code for r in responses] == [201, 201], [r.text for r in responses]
    assert sorted(r.json()["imported"] for r in responses) == [0, 11]
    assert counts(make_session) == (11, 1)
