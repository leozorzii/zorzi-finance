"""Modo demo: dados inventados, carga idempotente e a trava que protege o banco real."""

import os
import socket
import sqlite3
import subprocess
import sys
import time
import urllib.request
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.demo import REPO_ROOT, DemoRefusedError, _point_app_to, check_target
from app.demo_data import demo_files, first_day_of_window
from app.demo_load import DEMO_LOGIN_TEXT, DEMO_USER, load_demo
from app.importers.detect import parse_file
from app.models import (
    Category,
    ImportLog,
    Meal,
    MealFavorite,
    Transaction,
    User,
    Workout,
    WorkoutScheduleDay,
)
from app.seed import KNOWN_PEOPLE_RULE
from app.services import investments, meals, passwords, workouts
from app.services.fixed_expenses import list_month
from app.services.goals import list_goals

BACKEND = Path(__file__).resolve().parents[1]
TODAY = date(2026, 12, 27)


def parsed(today: date):
    return [(f.account, row) for f in demo_files(today) for row in parse_file(f.content)[1]]


@pytest.fixture
def isolated_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """`_point_app_to` grava no ambiente: cada teste que o chama trabalha numa cópia."""
    monkeypatch.setattr(os, "environ", dict(os.environ))


def snapshot(session: Session) -> list[tuple]:
    query = select(
        Transaction.account_id, Transaction.date, Transaction.description, Transaction.amount
    )
    return sorted(tuple(row) for row in session.execute(query))


def test_same_day_gives_the_same_bytes():
    assert demo_files(TODAY) == demo_files(TODAY)


@pytest.mark.parametrize(
    "today",
    [date(2026, 1, 1), date(2026, 3, 31), date(2027, 2, 28), date(2026, 12, 31)],
)
def test_covers_six_months_and_never_the_future(today):
    days = [row.date for _account, row in parsed(today)]

    assert max(days) <= today
    assert min(days) >= first_day_of_window(today)
    assert len({(d.year, d.month) for d in days}) == 6


def test_there_is_always_an_installment_in_progress():
    for offset in range(24):
        today = date(2026 + offset // 12, offset % 12 + 1, 3)
        latest = {}
        for _account, row in parsed(today):
            if row.total_installments:
                latest[row.description] = row
        assert any(r.installment_number < r.total_installments for r in latest.values()), today


def test_bill_payment_matches_on_both_accounts():
    rows = parsed(TODAY)
    paid_from_checking = sorted(
        (r.date, -r.amount) for a, r in rows if a == "checking" and r.is_bill_payment
    )
    received_by_card = sorted(
        (r.date, r.amount) for a, r in rows if a == "card" and r.is_bill_payment
    )

    assert paid_from_checking == received_by_card
    assert len(paid_from_checking) == 6


def test_load_goes_through_the_real_categorization(session: Session):
    load_demo(session, TODAY)

    names = set(
        session.scalars(select(Category.name).join(Transaction).distinct()),
    )
    assert names >= {
        "Alimentação",
        "Assinaturas",
        "Barbearia",
        "Compras online",
        "Delivery",
        "Educação",
        "Investimento",
        "Lazer",
        "Outros",
        "Pix para pessoas",
        "Renda",
        "Saúde",
        "Transferência interna",
        "Transporte por app",
    }
    excluded = session.scalars(
        select(Transaction.bank_type).where(Transaction.exclude_from_reports)
    ).all()
    assert {"Pagamento de fatura", "Aplicação RDB", "Resgate RDB"} <= set(excluded)

    spent = select(func.count()).select_from(Transaction).where(Transaction.amount < 0)
    others = spent.join(Category).where(Category.name == "Outros")
    assert session.scalar(others) < session.scalar(spent) / 5


def test_loading_twice_adds_nothing(session: Session):
    first = load_demo(session, TODAY)
    before = snapshot(session)
    logs = session.scalar(select(func.count()).select_from(ImportLog))

    second = load_demo(session, TODAY)

    assert first == len(before) > 200
    assert second == 0
    assert snapshot(session) == before
    assert session.scalar(select(func.count()).select_from(ImportLog)) == logs


def test_demo_has_goals_with_history_and_loads_them_once(session: Session):
    load_demo(session, date(2026, 11, 10))
    load_demo(session, TODAY)

    goals = list_goals(session, year=TODAY.year, month=TODAY.month, today=TODAY).goals

    assert len(goals) == 5
    assert all(goal.current and goal.history for goal in goals)


def test_demo_has_fixed_expenses_in_every_state(session: Session):
    load_demo(session, TODAY)

    october = list_month(session, month=date(2026, 10, 1), today=TODAY).items
    current = list_month(session, month=date(2026, 12, 1), today=TODAY).items

    assert [i.name for i in current] == ["Academia", "Internet", "Plano de celular"]
    assert [i.status for i in october] == ["paid", "paid", "paid"]
    assert october[0].payment.transaction and october[1].payment.transaction
    academia, internet, phone = current
    assert [i.status for i in current] == ["paid", "overdue", "expected"]
    assert internet.suggestions[0].description.startswith("Provedor Nuvem Fibra")
    assert academia.payment.transaction


def test_loading_the_demo_again_keeps_three_fixed_expenses(session: Session):
    load_demo(session, date(2026, 11, 10))
    load_demo(session, TODAY)

    items = list_month(session, month=date(2026, 12, 1), today=TODAY).items

    assert len(items) == 3


def test_loading_later_only_completes_what_was_missing(session: Session):
    load_demo(session, date(2026, 11, 10))
    load_demo(session, TODAY)
    incremental = [r for r in snapshot(session) if r[1] >= first_day_of_window(TODAY)]

    fresh = sorted((r.date, r.description, r.amount) for _account, r in parsed(TODAY))

    assert sorted(row[1:] for row in incremental) == fresh
    assert all(isinstance(amount, Decimal) for _d, _t, amount in fresh)


# --- A trava ----------------------------------------------------------------------------------


def test_demo_has_an_investment_with_yield_and_a_pending_link(session: Session):
    today = date(2026, 12, 27)
    load_demo(session, today)
    load_demo(session, today)

    data = investments.overview(session, today)
    (box,) = data.items
    assert box.missing_rates is False
    assert box.gross > box.net > box.principal > 0
    assert {lot.income_tax_percent for lot in box.lots} >= {"17.5", "22.5"}
    assert all(m.shortfall is None for m in box.movements)
    assert any(p.kind == "contribution" for p in data.pending)


@pytest.mark.parametrize("name", ["finance.db", "demo.db", "sub/other.db"])
def test_refuses_anything_inside_data(name):
    with pytest.raises(DemoRefusedError, match="data"):
        check_target(REPO_ROOT / "data" / name)


def make_other_database(path: Path) -> None:
    with sqlite3.connect(path) as connection:
        connection.execute("CREATE TABLE accounts (id CHAR(32), name TEXT)")
        connection.execute("INSERT INTO accounts VALUES ('abc', 'Minha conta')")
    connection.close()


@pytest.mark.parametrize("content", [b"", b"isto nao e um banco"])
def test_refuses_existing_files_that_are_not_the_demo(tmp_path: Path, content: bytes):
    target = tmp_path / "x.db"
    target.write_bytes(content)

    with pytest.raises(DemoRefusedError):
        check_target(target)

    assert target.read_bytes() == content


@pytest.mark.parametrize("name", ["real%20x.db", "real%2Ex.db", "real?x.db", "real%x.db"])
def test_refuses_a_path_the_engine_would_open_as_another_file(tmp_path: Path, name: str):
    """O SQLAlchemy decodifica `%XX` e corta no `?`: o conferido não seria o aberto."""
    with pytest.raises(DemoRefusedError, match="caracter"):
        check_target(tmp_path / name)


def test_an_encoded_path_never_changes_the_database_it_decodes_to(tmp_path: Path):
    real = tmp_path / "real x.db"
    make_other_database(real)
    before = real.read_bytes()

    result = run_demo("--db", str(tmp_path / "real%20x.db"), env=dict(os.environ))

    assert result.returncode == 1
    assert "Recusado" in result.stderr
    assert real.read_bytes() == before


def test_refuses_a_database_with_other_accounts_without_touching_it(tmp_path: Path):
    target = tmp_path / "real.db"
    make_other_database(target)
    before = target.read_bytes()

    with pytest.raises(DemoRefusedError):
        check_target(target)

    assert target.read_bytes() == before


def run_demo(*args: str, env: dict[str, str]) -> subprocess.CompletedProcess:
    # No Windows um processo filho escreve em cp1252; os dois lados precisam falar UTF-8.
    return subprocess.run(
        [sys.executable, "-m", "app.demo", *args],
        cwd=BACKEND,
        env=env | {"PYTHONIOENCODING": "utf-8"},
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def test_command_is_idempotent_and_ignores_the_configured_database(tmp_path: Path):
    real = tmp_path / "real.db"
    make_other_database(real)
    before = real.read_bytes()
    env = os.environ | {"DATABASE_URL": f"sqlite:///{real.as_posix()}"}
    target = tmp_path / "demo.db"

    first = run_demo("--db", str(target), env=env)
    second = run_demo("--db", str(target), env=env)
    refused = run_demo("--db", str(real), env=env)

    assert first.returncode == 0, first.stderr
    assert second.returncode == 0, second.stderr
    assert "0 lançamentos novos" in second.stdout
    assert refused.returncode == 1
    assert "Recusado" in refused.stderr
    assert real.read_bytes() == before


def test_command_ignores_the_personal_seed_file(tmp_path: Path):
    personal = tmp_path / "seed.json"
    personal.write_text('{"known_people": ["PESSOA DE TESTE"]}', encoding="utf-8")
    target = tmp_path / "demo.db"

    result = run_demo("--db", str(target), env=os.environ | {"SEED_FILE": str(personal)})

    assert result.returncode == 0, result.stderr
    connection = sqlite3.connect(target)
    names = {row[0] for row in connection.execute("SELECT name FROM rules")}
    connection.close()
    assert KNOWN_PEOPLE_RULE not in names


def test_the_api_started_by_the_demo_cannot_see_personal_settings(tmp_path: Path, isolated_env):
    os.environ["DATABASE_URL"] = "sqlite:///outro.db"
    os.environ["SEED_FILE"] = "seed.json"

    _point_app_to(tmp_path / "demo.db")
    assert os.environ["CDI_FETCH_ENABLED"] == "false"

    assert os.environ["DATABASE_URL"].endswith("/demo.db")
    assert not Path(os.environ["SEED_FILE"]).exists()


# Espião instalado em todo processo Python do teste (o comando e o Alembic que ele chama): anota e
# barra qualquer acesso à pasta data/, onde ficam o banco e o seed padrão.
SPY = """
import os, sys

DATA = os.path.normcase(os.environ["SPY_DATA_DIR"])

def log(line):
    with real_open(os.environ["SPY_LOG"], "a", encoding="utf-8") as file:
        file.write(line + "\\n")

def touches_data(value):
    if not isinstance(value, (str, os.PathLike)):
        return False
    return DATA in os.path.normcase(os.path.abspath(os.fsdecode(value)))

def audit(event, args):
    if event in ("open", "os.mkdir", "sqlite3.connect") and args and touches_data(args[0]):
        log(f"TOCOU {event} {args[0]}")
        raise PermissionError("o teste proíbe tocar em data/")

def stat(path, *args, **kwargs):  # `Path.exists()` não gera evento de auditoria
    # Só o que está DENTRO da pasta: a trava precisa olhar a própria data/ para recusá-la.
    if touches_data(path) and os.path.normcase(os.path.abspath(path)) != DATA:
        log(f"TOCOU stat {path}")
    return real_stat(path, *args, **kwargs)

real_open, real_stat = open, os.stat
os.stat = stat
log("espiao ligado")
sys.addaudithook(audit)
"""


def free_port() -> int:
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        return server.getsockname()[1]


def wait_until_ready(process: subprocess.Popen, port: int) -> None:
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline and process.poll() is None:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/ready", timeout=2).close()
            return
        except OSError:
            time.sleep(0.2)
    pytest.fail("a API da demo não respondeu")


def test_the_command_and_its_api_never_reach_the_default_database_or_seed(tmp_path: Path):
    (tmp_path / "sitecustomize.py").write_text(SPY, encoding="utf-8")
    log = tmp_path / "spy.log"
    # Sem DATABASE_URL e SEED_FILE: valem os padrões do app, que apontam para data/.
    env = {k: v for k, v in os.environ.items() if k not in ("DATABASE_URL", "SEED_FILE")}
    env |= {
        "PYTHONPATH": str(tmp_path),
        "SPY_LOG": str(log),
        "SPY_DATA_DIR": str(REPO_ROOT / "data"),
    }
    port = free_port()
    command = [sys.executable, "-m", "app.demo", "--db", str(tmp_path / "demo.db")]

    with (tmp_path / "out.txt").open("w") as output:
        process = subprocess.Popen(
            [*command, "--serve", "--port", str(port)],
            cwd=BACKEND,
            env=env,
            stdout=output,
            stderr=output,
        )
        try:
            wait_until_ready(process, port)
        except BaseException:
            print(
                log.read_text(encoding="utf-8"), (tmp_path / "out.txt").read_text(errors="replace")
            )
            raise
        finally:
            process.terminate()
            process.wait(timeout=30)

    lines = log.read_text(encoding="utf-8").splitlines()
    assert lines.count("espiao ligado") >= 2  # o comando e o Alembic
    assert [line for line in lines if line.startswith("TOCOU")] == []


# --- Login da demo ----------------------------------------------------------------------------


def test_the_demo_user_is_created_once_and_its_phrase_keeps_working(session: Session):
    load_demo(session, TODAY)
    first = session.scalars(select(User)).one()
    original_hash = first.password_hash

    load_demo(session, TODAY)

    user = session.scalars(select(User)).one()
    assert user.name == DEMO_USER
    assert user.password_hash == original_hash
    assert passwords.verify_password(DEMO_LOGIN_TEXT, user.password_hash)


def test_reloading_the_demo_restores_a_changed_phrase(session: Session):
    load_demo(session, TODAY)
    user = session.scalars(select(User)).one()
    user.password_hash = passwords.hash_password("outra frase secreta comprida")
    session.commit()

    load_demo(session, TODAY)

    assert passwords.verify_password(
        DEMO_LOGIN_TEXT, session.scalars(select(User)).one().password_hash
    )


def test_the_demo_points_the_login_to_its_own_settings(tmp_path: Path, isolated_env):
    os.environ["SESSION_COOKIE_SECURE"] = "true"
    os.environ["TRUST_PROXY"] = "true"
    os.environ.pop("APP_ORIGINS", None)

    _point_app_to(tmp_path / "demo.db")

    assert os.environ["SESSION_COOKIE_NAME"] == "zorzi_demo_session"
    assert os.environ["SESSION_COOKIE_SECURE"] == "false"
    assert os.environ["TRUST_PROXY"] == "false"
    config = Settings()
    assert "http://localhost:5173" in config.app_origins
    assert "http://127.0.0.1:5174" in config.app_origins


def test_the_command_shows_how_to_log_in(tmp_path: Path):
    env = os.environ | {"PYTHONIOENCODING": "utf-8"}

    result = run_demo("--db", str(tmp_path / "demo.db"), env=env)

    assert result.returncode == 0, result.stderr
    assert DEMO_USER in result.stdout
    assert DEMO_LOGIN_TEXT in result.stdout


def test_the_demo_never_takes_over_another_user(session: Session):
    load_demo(session, TODAY)
    user = session.scalars(select(User)).one()
    user.name, user.password_hash = "dona", "hash-de-outra-pessoa"
    session.commit()

    load_demo(session, TODAY)

    user = session.scalars(select(User)).one()
    assert (user.name, user.password_hash) == ("dona", "hash-de-outra-pessoa")


def test_demo_has_invented_workouts_and_a_second_load_adds_none(session: Session) -> None:
    load_demo(session, TODAY)
    first = session.scalar(select(func.count()).select_from(Workout))

    load_demo(session, TODAY)

    assert first >= 8
    assert session.scalar(select(func.count()).select_from(Workout)) == first
    assert session.scalar(select(func.count()).select_from(WorkoutScheduleDay)) == 4
    assert session.scalar(select(func.max(Workout.day))) <= TODAY
    assert {kind for (kind,) in session.execute(select(Workout.kind))} == {"strength", "activity"}


def test_demo_does_not_recreate_a_deleted_workout(session: Session) -> None:
    load_demo(session, TODAY)
    workout = session.scalars(select(Workout)).first()
    before = session.scalar(select(func.count()).select_from(Workout))
    workouts.delete(session, workout.id)

    load_demo(session, TODAY)

    assert session.scalar(select(func.count()).select_from(Workout)) == before - 1


def test_demo_has_invented_meals_and_a_load_on_another_day_repeats_none(session: Session) -> None:
    load_demo(session, TODAY)
    first = session.scalar(select(func.count()).select_from(Meal))

    load_demo(session, TODAY + timedelta(days=1))

    assert first == 63  # três por dia, três semanas
    assert session.scalar(select(func.count()).select_from(Meal)) == first + 3
    assert session.scalar(select(func.count()).select_from(MealFavorite)) == 3
    assert session.scalar(select(func.max(Meal.day))) == TODAY


def test_demo_keeps_what_was_edited_or_deleted_in_the_meals(session: Session) -> None:
    load_demo(session, TODAY)
    edited, removed = session.scalars(select(Meal).order_by(Meal.day, Meal.eaten_at).limit(2))
    edited.text, edited.revision = "corrigido na tela", 2
    session.commit()
    meals.delete(session, removed.id)

    load_demo(session, TODAY)

    assert session.get(Meal, edited.id).text == "corrigido na tela"
    assert session.get(Meal, removed.id) is None
