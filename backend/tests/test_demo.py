"""Modo demo: dados inventados, carga idempotente e a trava que protege o banco real."""

import os
import sqlite3
import subprocess
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.demo import REPO_ROOT, DemoRefusedError, _point_app_to, check_target
from app.demo_data import demo_files, first_day_of_window
from app.demo_load import load_demo
from app.importers.detect import parse_file
from app.models import Category, ImportLog, Transaction
from app.seed import KNOWN_PEOPLE_RULE

BACKEND = Path(__file__).resolve().parents[1]
TODAY = date(2026, 12, 27)


def parsed(today: date):
    return [(f.account, row) for f in demo_files(today) for row in parse_file(f.content)[1]]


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


def test_loading_later_only_completes_what_was_missing(session: Session):
    load_demo(session, date(2026, 11, 10))
    load_demo(session, TODAY)
    incremental = [r for r in snapshot(session) if r[1] >= first_day_of_window(TODAY)]

    fresh = sorted((r.date, r.description, r.amount) for _account, r in parsed(TODAY))

    assert sorted(row[1:] for row in incremental) == fresh
    assert all(isinstance(amount, Decimal) for _d, _t, amount in fresh)


# --- A trava ----------------------------------------------------------------------------------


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


def test_refuses_a_database_with_other_accounts_without_touching_it(tmp_path: Path):
    target = tmp_path / "real.db"
    make_other_database(target)
    before = target.read_bytes()

    with pytest.raises(DemoRefusedError):
        check_target(target)

    assert target.read_bytes() == before


def run_demo(*args: str, env: dict[str, str]) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-m", "app.demo", *args],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )


def test_command_is_idempotent_and_ignores_the_configured_database(tmp_path: Path):
    real = tmp_path / "real.db"
    make_other_database(real)
    before = real.read_bytes()
    env = os.environ | {
        "DATABASE_URL": f"sqlite:///{real.as_posix()}",
        "PYTHONIOENCODING": "utf-8",
    }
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


def test_the_api_started_by_the_demo_cannot_see_personal_settings(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
):
    monkeypatch.setenv("DATABASE_URL", "sqlite:///outro.db")  # o monkeypatch restaura no fim
    monkeypatch.setenv("SEED_FILE", "seed.json")

    _point_app_to(tmp_path / "demo.db")

    assert os.environ["DATABASE_URL"].endswith("/demo.db")
    assert not Path(os.environ["SEED_FILE"]).exists()
