"""`python -m app.auth`: cria o usuário e redefine a senha pelo terminal."""

import getpass
import io
import sys
import threading
from datetime import UTC, datetime

import pytest
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app import auth
from app.models import LoginAttempt, LoginSession, User
from app.services import passwords

PASSWORD = "uma frase secreta com acentuação"


@pytest.fixture(autouse=True)
def test_database(engine: Engine, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(auth, "SessionLocal", sessionmaker(bind=engine, expire_on_commit=False))


def pipe(monkeypatch: pytest.MonkeyPatch, data: bytes) -> None:
    monkeypatch.setattr(sys, "stdin", io.TextIOWrapper(io.BytesIO(data), encoding="cp1252"))


def only_user(session: Session) -> User:
    session.expire_all()
    return session.scalars(select(User)).one()


@pytest.mark.parametrize("ending", ["", "\n", "\r\n"])
def test_create_user_reads_the_password_from_stdin_as_utf8(
    session: Session, monkeypatch: pytest.MonkeyPatch, ending: str
) -> None:
    pipe(monkeypatch, (PASSWORD + ending).encode("utf-8"))

    assert auth.main(["create-user", "--username", " dona ", "--password-stdin"]) == 0

    user = only_user(session)
    assert user.name == "dona"
    assert passwords.verify_password(PASSWORD, user.password_hash)


def test_second_user_is_refused(
    session: Session, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    pipe(monkeypatch, PASSWORD.encode())
    auth.main(["create-user", "--username", "dona", "--password-stdin"])
    pipe(monkeypatch, PASSWORD.encode())

    assert auth.main(["create-user", "--username", "outra", "--password-stdin"]) == 1

    assert "reset-password" in capsys.readouterr().err
    assert only_user(session).name == "dona"


@pytest.mark.parametrize("data", [b"curta", b"\xff" * 20])
def test_bad_password_is_refused_without_echoing_it(
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    data: bytes,
) -> None:
    pipe(monkeypatch, data)

    assert auth.main(["create-user", "--username", "dona", "--password-stdin"]) == 1

    assert "curta" not in "".join(capsys.readouterr())
    assert session.scalar(select(func.count()).select_from(User)) == 0


def test_interactive_mode_needs_a_terminal(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    pipe(monkeypatch, b"")

    assert auth.main(["create-user", "--username", "dona"]) == 1
    assert "--password-stdin" in capsys.readouterr().err


@pytest.mark.parametrize(("second", "code"), [(PASSWORD, 0), ("outra coisa bem diferente", 1)])
def test_interactive_password_is_typed_twice_without_echo(
    session: Session, monkeypatch: pytest.MonkeyPatch, second: str, code: int
) -> None:
    typed = iter([PASSWORD, second])
    monkeypatch.setattr(sys.stdin, "isatty", lambda: True, raising=False)
    monkeypatch.setattr(getpass, "getpass", lambda _prompt: next(typed))
    monkeypatch.setattr("builtins.input", lambda _prompt: "dona")

    assert auth.main(["create-user"]) == code
    assert session.scalar(select(func.count()).select_from(User)) == (1 if code == 0 else 0)


def test_reset_password_clears_sessions_and_attempts(
    session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    pipe(monkeypatch, PASSWORD.encode())
    auth.main(["create-user", "--username", "dona", "--password-stdin"])
    now = datetime.now(UTC)
    user = only_user(session)
    session.add(LoginSession(user_id=user.id, token_hash="h", created_at=now, last_used_at=now))
    session.add(LoginAttempt(ip="10.0.0.1", attempted_at=now))
    session.commit()
    pipe(monkeypatch, b"uma senha nova e comprida\n")

    assert auth.main(["reset-password", "--password-stdin"]) == 0

    assert passwords.verify_password("uma senha nova e comprida", only_user(session).password_hash)
    assert session.scalar(select(func.count()).select_from(LoginSession)) == 0
    assert session.scalar(select(func.count()).select_from(LoginAttempt)) == 0


def test_reset_password_without_a_user_fails(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    pipe(monkeypatch, PASSWORD.encode())

    assert auth.main(["reset-password", "--password-stdin"]) == 1
    assert "create-user" in capsys.readouterr().err


def test_two_simultaneous_create_user_leave_only_one(
    concurrent_engine: Engine, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Os dois passam pela conferência "já existe?" antes de qualquer um gravar."""
    make_session = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    monkeypatch.setattr(auth, "SessionLocal", make_session)
    both_checked = threading.Barrier(2, timeout=10)

    def wait_then_answer(_from_stdin: bool) -> str:
        both_checked.wait()
        return PASSWORD

    monkeypatch.setattr(auth, "_read_password", wait_then_answer)
    codes: list[int] = []

    def create(name: str) -> None:
        codes.append(auth.main(["create-user", "--username", name, "--password-stdin"]))

    threads = [threading.Thread(target=create, args=(name,)) for name in ("dona", "outra")]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert sorted(codes) == [0, 1]
    with make_session() as session:
        assert session.scalar(select(func.count()).select_from(User)) == 1
