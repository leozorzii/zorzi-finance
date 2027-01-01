"""Endpoints /auth/*: login, sessão, expiração, troca de senha e limite de tentativas."""

import contextlib
import hashlib
import json
import logging
import threading
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, delete, func, select, text, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app import auth as cli
from app.core.config import settings
from app.core.database import get_session, make_engine
from app.main import app
from app.models import LoginAttempt, LoginSession, User
from app.routers.auth import get_now
from app.services import login_attempts, login_sessions, passwords

PASSWORD = "uma frase secreta bem comprida"
NEW_PASSWORD = "outra frase secreta comprida"
START = datetime(2026, 12, 10, 12, 0, tzinfo=UTC)
BASE_URL = "https://localhost"  # o cookie é Secure: só volta em HTTPS


class Clock:
    def __init__(self) -> None:
        self.now = START

    def __call__(self) -> datetime:
        return self.now

    def advance(self, **delta: float) -> None:
        self.now += timedelta(**delta)


@pytest.fixture
def clock() -> Clock:
    return Clock()


@pytest.fixture
def user(session: Session) -> User:
    user = User(name="dona", password_hash=passwords.hash_password(PASSWORD))
    session.add(user)
    session.commit()
    return user


@pytest.fixture
def api(
    anonymous_client: TestClient, clock: Clock, user: User, monkeypatch: pytest.MonkeyPatch
) -> TestClient:
    app.dependency_overrides[get_now] = clock
    monkeypatch.setitem(app.state._state, "clock", clock)  # o relógio do middleware
    return anonymous_client


def login(api: TestClient, password: str = PASSWORD, username: str = "dona", **headers):
    return api.post(
        "/auth/login", json={"username": username, "password": password}, headers=headers
    )


def count(session: Session, model) -> int:
    session.expire_all()
    return session.scalar(select(func.count()).select_from(model))


def me_with(token: str) -> int:
    other = TestClient(app, base_url=BASE_URL)
    return other.get("/auth/me", headers={"Cookie": f"zorzi_session={token}"}).status_code


# Login e cookie


def test_login_sets_a_locked_down_cookie_and_stores_only_the_token_hash(
    api: TestClient, session: Session
) -> None:
    response = login(api)

    assert response.status_code == 200
    assert response.json() == {"username": "dona"}
    cookie = response.headers["set-cookie"].lower()
    for attribute in ("httponly", "samesite=strict", "path=/", "secure", "max-age=604800"):
        assert attribute in cookie
    assert "domain" not in cookie
    token = response.cookies["zorzi_session"]
    assert len(token) >= 43
    stored = session.scalar(select(LoginSession.token_hash))
    assert stored == hashlib.sha256(token.encode()).hexdigest()
    assert api.get("/auth/me").json() == {"username": "dona"}


def test_each_login_gets_a_new_token(api: TestClient) -> None:
    assert login(api).cookies["zorzi_session"] != login(api).cookies["zorzi_session"]


def test_cookie_name_and_secure_flag_are_configurable(
    api: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "session_cookie_name", "demo_session")
    monkeypatch.setattr(settings, "session_cookie_secure", False)

    cookie = login(api).headers["set-cookie"].lower()

    assert cookie.startswith("demo_session=")
    assert "secure" not in cookie
    assert api.get("/auth/me").status_code == 200


def test_wrong_password_and_unknown_user_answer_the_same(api: TestClient) -> None:
    wrong = login(api, "senha errada mas comprida")
    unknown = login(api, username="ninguem")
    short = login(api, "curta")

    assert wrong.status_code == unknown.status_code == short.status_code == 401
    assert wrong.json() == unknown.json() == short.json()
    assert wrong.json() == {"detail": "Usuário ou senha incorretos."}
    assert "set-cookie" not in wrong.headers


def test_login_is_refused_if_the_password_changes_while_it_is_being_checked(
    api: TestClient, session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = passwords.verify_password
    replacement = passwords.hash_password(NEW_PASSWORD)

    def verify_then_reset(password: str, encoded: str | None) -> bool:
        result = real(password, encoded)
        session.get(User, user.id).password_hash = replacement
        session.commit()
        return result

    monkeypatch.setattr(passwords, "verify_password", verify_then_reset)

    assert login(api).status_code == 401
    assert count(session, LoginSession) == 0


# Sessão e expiração


@pytest.mark.parametrize("path", ["/auth/logout", "/auth/logout-all"])
def test_without_a_session_the_answer_is_401(api: TestClient, path: str) -> None:
    assert api.post(path).status_code == 401
    assert api.get("/auth/me").status_code == 401
    body = {"current_password": PASSWORD, "new_password": NEW_PASSWORD}
    assert api.post("/auth/password", json=body).status_code == 401


def test_logout_invalidates_only_this_cookie(api: TestClient) -> None:
    other = login(api).cookies["zorzi_session"]
    mine = login(api).cookies["zorzi_session"]

    response = api.post("/auth/logout")

    assert response.status_code == 204
    assert 'zorzi_session=""' in response.headers["set-cookie"]
    assert me_with(mine) == 401
    assert me_with(other) == 200


def test_logout_all_invalidates_every_cookie(api: TestClient, session: Session) -> None:
    other = login(api).cookies["zorzi_session"]
    login(api)

    assert api.post("/auth/logout-all").status_code == 204
    assert me_with(other) == 401
    assert count(session, LoginSession) == 0


def test_session_expires_after_12_hours_without_use(api: TestClient, clock: Clock) -> None:
    login(api)

    clock.advance(hours=11, minutes=59)
    assert api.get("/accounts").status_code == 200
    clock.advance(hours=12)
    assert api.get("/accounts").status_code == 401


def test_session_expires_7_days_after_login_even_in_use(api: TestClient, clock: Clock) -> None:
    login(api)

    for _ in range(16):  # 16 × 10 h = 6 dias e 16 h
        clock.advance(hours=10)
        assert api.get("/accounts").status_code == 200
    clock.advance(hours=8)
    assert api.get("/accounts").status_code == 401


def test_last_use_is_written_at_most_every_5_minutes(
    api: TestClient, clock: Clock, session: Session
) -> None:
    def last_used() -> datetime:
        session.expire_all()
        value = session.scalar(select(LoginSession.last_used_at))
        return value if value.tzinfo else value.replace(tzinfo=UTC)

    login(api)
    clock.advance(minutes=4, seconds=59)
    api.get("/accounts")
    assert last_used() == START

    clock.advance(seconds=1)
    api.get("/accounts")
    assert last_used() == START + timedelta(minutes=5)


# Troca de senha


def change(api: TestClient, current: str = PASSWORD, new: str = NEW_PASSWORD):
    return api.post("/auth/password", json={"current_password": current, "new_password": new})


def test_password_change_drops_every_session_and_opens_a_new_one(
    api: TestClient, session: Session
) -> None:
    other = login(api).cookies["zorzi_session"]
    old = login(api).cookies["zorzi_session"]

    response = change(api)

    assert response.status_code == 200
    new = response.cookies["zorzi_session"]
    assert me_with(old) == me_with(other) == 401
    assert me_with(new) == 200
    assert count(session, LoginSession) == 1
    assert count(session, LoginAttempt) == 0
    assert login(api).status_code == 401
    assert login(api, NEW_PASSWORD).status_code == 200


def test_wrong_current_password_is_403_and_keeps_the_session(api: TestClient) -> None:
    login(api)

    response = change(api, current="senha errada mas comprida")

    assert response.status_code == 403
    assert response.json() == {"detail": "Senha atual incorreta."}
    assert api.get("/auth/me").status_code == 200


def test_new_password_too_short_is_422_and_is_not_an_attempt(
    api: TestClient, session: Session
) -> None:
    login(api)

    response = change(api, new="curta demais")

    assert response.status_code == 422
    assert "entre 15 e 128" in response.json()["detail"]
    assert count(session, LoginAttempt) == 0


def test_password_change_counts_against_the_attempt_limit(api: TestClient) -> None:
    login(api)
    for _ in range(5):
        assert change(api, current="senha errada mas comprida").status_code == 403

    assert change(api).status_code == 429


# Limite de tentativas


def fail(api: TestClient, times: int, **headers) -> list[int]:
    return [login(api, "senha errada mas comprida", **headers).status_code for _ in range(times)]


def test_sixth_wrong_attempt_is_429_before_scrypt(
    api: TestClient, session: Session, clock: Clock, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert fail(api, 5) == [401] * 5
    clock.advance(minutes=1)
    monkeypatch.setattr(passwords, "verify_password", lambda *_: pytest.fail("calculou scrypt"))

    response = login(api)

    assert response.status_code == 429
    assert response.headers["retry-after"] == str(14 * 60)
    assert response.json()["detail"].startswith("Muitas tentativas")
    assert count(session, LoginAttempt) == 5  # a recusada é apagada


def test_attempts_leave_the_window_after_15_minutes(api: TestClient, clock: Clock) -> None:
    fail(api, 5)

    clock.advance(minutes=15, seconds=1)

    assert login(api).status_code == 200


def test_success_deletes_only_its_own_attempt(api: TestClient, session: Session) -> None:
    fail(api, 4)

    assert login(api).status_code == 200

    assert count(session, LoginAttempt) == 4


def test_twenty_errors_block_every_ip(api: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "trust_proxy", True)
    for host in range(4):
        assert fail(api, 5, **{"X-Real-IP": f"10.0.0.{host}"}) == [401] * 5

    response = login(api, **{"X-Real-IP": "10.0.0.99"})

    assert response.status_code == 429
    assert int(response.headers["retry-after"]) == 15 * 60


def test_real_ip_header_is_ignored_without_trust_proxy(api: TestClient, session: Session) -> None:
    fail(api, 1, **{"X-Real-IP": "10.0.0.1"})

    assert session.scalar(select(LoginAttempt.ip)) == "testclient"


def test_invalid_real_ip_falls_back_to_the_peer(
    api: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "trust_proxy", True)

    fail(api, 1, **{"X-Real-IP": "not-an-ip"})

    assert session.scalar(select(LoginAttempt.ip)) == "testclient"


@pytest.fixture
def concurrent_api(
    concurrent_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> Iterator[sessionmaker[Session]]:
    make_session = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    with make_session() as session:
        session.add(User(name="dona", password_hash=passwords.hash_password(PASSWORD)))
        session.commit()

    def override() -> Iterator[Session]:
        with make_session() as session:
            yield session

    app.dependency_overrides[get_session] = override
    monkeypatch.setitem(app.state._state, "session_factory", make_session)
    yield make_session
    app.dependency_overrides.clear()


def test_exactly_five_of_the_simultaneous_attempts_pass(
    concurrent_api: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    """A contagem espera as outras gravarem: sem o lock, todas veriam oito e levariam 429.

    Com o lock elas não conseguem chegar juntas; a espera estoura uma vez e segue.
    """
    total = 8
    together = threading.Barrier(total, timeout=10)
    real_count = login_attempts._recent

    all_inserted = threading.Barrier(total, timeout=1)

    def count_after_the_others(*args, **kwargs):
        with contextlib.suppress(threading.BrokenBarrierError):
            all_inserted.wait()
        return real_count(*args, **kwargs)

    monkeypatch.setattr(login_attempts, "_recent", count_after_the_others)
    statuses: list[int] = []

    def attempt() -> None:
        api = TestClient(app, base_url=BASE_URL)
        together.wait()
        statuses.append(login(api, "senha errada mas comprida").status_code)

    threads = [threading.Thread(target=attempt) for _ in range(total)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert sorted(statuses) == [401] * 5 + [429] * 3


def reset_clears_attempts(session: Session) -> None:
    session.execute(delete(LoginAttempt))
    session.commit()


def test_failure_is_recorded_even_if_a_reset_erases_the_attempt_before_the_count(
    api: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_count = login_attempts._recent

    def reset_then_count(*args, **kwargs):
        reset_clears_attempts(session)
        return real_count(*args, **kwargs)

    monkeypatch.setattr(login_attempts, "_recent", reset_then_count)

    assert fail(api, 1) == [401]
    assert count(session, LoginAttempt) == 1


@pytest.mark.parametrize("endpoint", ["login", "password"])
def test_failure_is_recorded_even_if_a_reset_happens_during_scrypt(
    api: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch, endpoint: str
) -> None:
    login(api)

    def reset_then_refuse(*_args) -> bool:
        reset_clears_attempts(session)
        return False

    monkeypatch.setattr(passwords, "verify_password", reset_then_refuse)

    status = login(api).status_code if endpoint == "login" else change(api).status_code

    assert status == (401 if endpoint == "login" else 403)
    assert count(session, LoginAttempt) == 1


def test_a_slower_request_does_not_move_last_use_backwards(
    api: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    token = login(api).cookies["zorzi_session"]
    newer = START + timedelta(minutes=10)
    real = login_sessions._as_utc
    written = []

    def write_newer_after_the_read(value: datetime) -> datetime:
        if not written:
            written.append(True)
            session.execute(
                update(LoginSession)
                .values(last_used_at=newer)
                .execution_options(synchronize_session=False)
            )
        return real(value)

    monkeypatch.setattr(login_sessions, "_as_utc", write_newer_after_the_read)

    assert login_sessions.resolve(session, token, START + timedelta(minutes=6)) is not None

    stored = session.scalar(select(LoginSession.last_used_at))
    assert real(stored) == newer


def test_checking_the_session_does_not_keep_it_alive(
    api: TestClient, clock: Clock, session: Session
) -> None:
    """A tela consulta `/auth/me` de tempos em tempos: se isso renovasse, nunca expiraria."""
    login(api)

    clock.advance(hours=11)
    assert api.get("/auth/me").status_code == 200
    assert session.scalar(select(LoginSession.last_used_at)).hour == START.hour
    clock.advance(hours=1)
    assert api.get("/auth/me").status_code == 401


# Corridas entre sair e trocar a senha


def test_a_password_change_does_not_revive_a_session_closed_meanwhile(
    api: TestClient, session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    login(api)
    old_hash = session.scalar(select(User.password_hash))
    real = passwords.hash_password

    def logout_during_the_hash(password: str) -> str:
        session.execute(delete(LoginSession))
        session.commit()
        return real(password)

    monkeypatch.setattr(passwords, "hash_password", logout_during_the_hash)

    response = api.post(
        "/auth/password", json={"current_password": PASSWORD, "new_password": NEW_PASSWORD}
    )

    assert response.status_code == 401
    assert "set-cookie" not in response.headers
    assert count(session, LoginSession) == 0
    assert count(session, LoginAttempt) == 0
    assert session.scalar(select(User.password_hash)) == old_hash


def test_logout_also_ends_the_session_that_replaced_this_one(
    api: TestClient, session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A troca de senha terminou entre a conferência do cookie e o `logout`."""
    login(api)
    real = login_sessions.close

    def rotate_then_close(db: Session, token: str) -> bool:
        db.execute(delete(LoginSession))
        login_sessions.open_session(db, user.id, START)
        db.commit()
        return real(db, token)

    monkeypatch.setattr(login_sessions, "close", rotate_then_close)

    assert api.post("/auth/logout").status_code == 204
    assert count(session, LoginSession) == 0


# Respostas e log


def test_auth_responses_are_never_cached(api: TestClient) -> None:
    responses = [api.get("/auth/me"), api.post("/auth/login", json={}), login(api)]
    fail(api, 5)
    responses.append(login(api))

    assert [r.status_code for r in responses] == [401, 422, 200, 429]
    assert [r.headers["cache-control"] for r in responses] == ["no-store"] * 4


@pytest.mark.parametrize(
    "body",
    [
        {"password": PASSWORD},
        {"username": "dona", "password": [PASSWORD]},
        {"username": "dona", "password": PASSWORD * 100},
    ],
)
def test_validation_errors_never_echo_the_password(api: TestClient, body: dict) -> None:
    response = api.post("/auth/login", json=body)

    assert response.status_code == 422
    assert PASSWORD not in response.text
    assert response.json() == {"detail": "Dados inválidos. Confira os campos enviados."}


def test_nothing_secret_is_logged(api: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)

    token = login(api).cookies["zorzi_session"]
    fail(api, 1)
    change(api)

    for secret in (PASSWORD, NEW_PASSWORD, "senha errada", token):
        assert secret not in caplog.text


@pytest.mark.parametrize("username", ["do\x00na", "do\ud800na"])
def test_username_the_database_cannot_store_is_422(api: TestClient, username: str) -> None:
    body = json.dumps({"username": username, "password": PASSWORD})

    response = api.post("/auth/login", content=body, headers={"Content-Type": "application/json"})

    assert response.status_code == 422


def test_database_errors_do_not_carry_the_parameters(tmp_path: Path) -> None:
    """O traceback do Uvicorn traria o hash da senha ou do token."""
    engine = make_engine(f"sqlite:///{(tmp_path / 'log.db').as_posix()}")

    with pytest.raises(OperationalError) as error, engine.connect() as connection:
        connection.execute(text("SELECT * FROM missing WHERE x = :x"), {"x": "segredo-do-hash"})

    engine.dispose()
    assert "segredo-do-hash" not in str(error.value)


# Aparelho de confiança (docs/specs/0110-aparelho-de-confianca.md)

THIRTY_DAYS = "max-age=2592000"


def trusted_login(api: TestClient):
    body = {"username": "dona", "password": PASSWORD, "trusted_device": True}
    return api.post("/auth/login", json=body)


def trusted_flags(session: Session) -> list[bool]:
    session.expire_all()
    return sorted(session.scalars(select(LoginSession.trusted)))


def test_trusted_login_asks_the_browser_to_keep_the_cookie_30_days(
    api: TestClient, session: Session
) -> None:
    cookie = trusted_login(api).headers["set-cookie"].lower()

    for attribute in ("httponly", "samesite=strict", "secure", THIRTY_DAYS):
        assert attribute in cookie
    assert trusted_flags(session) == [True]


def test_without_the_field_the_session_is_the_usual_one(api: TestClient, session: Session) -> None:
    assert "max-age=604800" in login(api).headers["set-cookie"].lower()
    assert trusted_flags(session) == [False]


def test_trusted_session_has_no_idle_limit_and_ends_30_days_after_login(
    api: TestClient, clock: Clock
) -> None:
    trusted_login(api)

    clock.advance(days=8)
    assert api.get("/accounts").status_code == 200
    clock.advance(days=21, hours=23)
    assert api.get("/accounts").status_code == 200
    clock.advance(hours=1)  # usar não renova: 30 dias desde o login
    assert api.get("/accounts").status_code == 401


def test_another_login_keeps_the_trusted_session_and_drops_the_expired_usual_one(
    api: TestClient, clock: Clock, session: Session
) -> None:
    trusted = trusted_login(api).cookies["zorzi_session"]
    login(api)

    clock.advance(days=2)
    login(api)  # abrir uma sessão limpa as vencidas

    assert trusted_flags(session) == [False, True]
    assert me_with(trusted) == 200


def test_logout_all_ends_trusted_sessions(api: TestClient, session: Session) -> None:
    trusted = trusted_login(api).cookies["zorzi_session"]
    login(api)

    assert api.post("/auth/logout-all").status_code == 204
    assert me_with(trusted) == 401
    assert count(session, LoginSession) == 0


def test_password_change_ends_the_other_trusted_device_and_keeps_this_one_trusted(
    api: TestClient, session: Session
) -> None:
    other = trusted_login(api).cookies["zorzi_session"]
    old = trusted_login(api).cookies["zorzi_session"]

    response = change(api)

    assert response.status_code == 200
    assert THIRTY_DAYS in response.headers["set-cookie"].lower()
    assert me_with(other) == me_with(old) == 401
    assert trusted_flags(session) == [True]


def test_password_change_does_not_make_a_usual_session_trusted(
    api: TestClient, session: Session
) -> None:
    trusted_login(api)
    login(api)  # a sessão deste aparelho

    assert "max-age=604800" in change(api).headers["set-cookie"].lower()
    assert trusted_flags(session) == [False]


def test_reset_password_ends_trusted_sessions(
    api: TestClient, session: Session, user: User, monkeypatch: pytest.MonkeyPatch
) -> None:
    trusted = trusted_login(api).cookies["zorzi_session"]
    monkeypatch.setattr(cli, "_read_password", lambda _from_stdin: NEW_PASSWORD)

    cli._reset_access(session, from_stdin=True)

    assert me_with(trusted) == 401
