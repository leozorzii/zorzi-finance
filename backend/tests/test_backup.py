"""Backup e restauração (spec 0015). Tudo em pastas temporárias: nada aqui toca em data/.

O SQLite é exercitado de verdade. No Postgres, o Docker é trocado por um dublê que só anota os
comandos.
"""

import io
import socket
import sqlite3
import subprocess
from contextlib import closing
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import text

from alembic import command
from app import backup, backup_docker
from app.core.config import REPO_ROOT, settings
from app.core.database import make_engine
from tests.test_migrations import BACKEND, insert_old_data

OLD_COLUMNS = (
    "id, account_id, date, effective_date, description, amount, type, category_id, dedup_hash, "
    "raw_data, created_at"
)


@pytest.fixture(autouse=True)
def sandbox(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Banco e pasta de backups temporários, e nenhuma API "ligada"."""
    db = tmp_path / "finance.db"
    monkeypatch.setattr(settings, "database_url", f"sqlite:///{db.as_posix()}")
    monkeypatch.setattr(backup, "BACKUP_DIR", tmp_path / "backups")
    monkeypatch.setattr(backup, "api_is_running", lambda _port: False)
    return db


def upgrade(revision: str) -> None:
    config = Config()
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    command.upgrade(config, revision)


def old_database() -> None:
    """Como o banco de quem ainda não atualizou: esquema antigo, sem as tabelas novas."""
    upgrade("0003")
    engine = make_engine(settings.database_url)
    insert_old_data(engine)
    engine.dispose()


def query(path: Path, sql: str) -> list[tuple]:
    with closing(sqlite3.connect(path)) as connection:
        rows = connection.execute(sql).fetchall()
        connection.commit()
        return rows


def transactions(path: Path) -> list[tuple]:
    return query(path, f"SELECT {OLD_COLUMNS} FROM transactions ORDER BY id")


def only_backup(pattern: str) -> Path:
    (found,) = backup.BACKUP_DIR.glob(pattern)
    return found


def test_create_works_on_an_old_schema_without_migrating(sandbox, tmp_path):
    old_database()
    target = tmp_path / "copia.db"

    assert backup.main(["create", str(target)]) == 0

    assert transactions(target) == transactions(sandbox)
    assert len(transactions(target)) == 1
    assert query(target, "SELECT version_num FROM alembic_version") == [("0003",)]
    assert query(sandbox, "SELECT version_num FROM alembic_version") == [("0003",)]


def test_create_without_a_name_goes_to_the_backup_folder_and_never_overwrites(sandbox, capsys):
    old_database()

    assert backup.main(["create"]) == 0
    assert backup.main(["create"]) == 0

    files = sorted(backup.BACKUP_DIR.iterdir())
    assert len(files) == 2
    assert all(file.suffix == ".db" for file in files)
    assert str(files[0]) in capsys.readouterr().out

    assert backup.main(["create", str(files[0])]) == 1
    assert "já existe" in capsys.readouterr().err


def test_create_refuses_other_extensions_and_a_missing_database(sandbox, tmp_path, capsys):
    assert backup.main(["create", str(tmp_path / "copia.db")]) == 1
    assert "não existe" in capsys.readouterr().err
    assert not sandbox.exists()

    old_database()
    assert backup.main(["create", str(tmp_path / "copia.db.bak")]) == 1
    assert ".db" in capsys.readouterr().err


def test_backup_upgrade_restore_brings_back_the_same_transactions(sandbox, tmp_path):
    old_database()
    before = transactions(sandbox)
    copy = tmp_path / "antigo.db"
    assert backup.main(["create", str(copy)]) == 0

    upgrade("head")
    query(sandbox, "DELETE FROM transactions")
    query(
        sandbox,
        "INSERT INTO login_attempts (id, ip, attempted_at) VALUES ('a', '1.1.1.1', '2026-12-01')",
    )

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert transactions(sandbox) == before
    head = backup.migrations().get_current_head()
    assert query(sandbox, "SELECT version_num FROM alembic_version") == [(head,)]
    assert query(sandbox, "SELECT count(*) FROM sessions") == [(0,)]
    assert query(sandbox, "SELECT count(*) FROM login_attempts") == [(0,)]
    # A cópia de segurança guarda o que havia antes da restauração (sem lançamentos).
    safety = only_backup("antes-de-restaurar-*.db")
    assert transactions(safety) == []
    assert query(safety, "SELECT count(*) FROM login_attempts") == [(1,)]
    assert not list(tmp_path.glob(".restore-*"))


def test_restore_revokes_the_sessions_that_were_in_the_backup(sandbox, tmp_path):
    upgrade("head")
    engine = make_engine(settings.database_url)
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, name, password_hash, singleton, created_at) "
                "VALUES ('u', 'd', 'h', 1, '2026-12-01')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at) "
                "VALUES ('s', 'u', 't', '2026-12-01', '2026-12-01')"
            )
        )
    engine.dispose()
    copy = tmp_path / "com-sessao.db"
    assert backup.main(["create", str(copy)]) == 0

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert query(sandbox, "SELECT count(*) FROM sessions") == [(0,)]
    assert query(sandbox, "SELECT name FROM users") == [("d",)]


def test_restore_works_without_a_current_database(sandbox, tmp_path):
    old_database()
    copy = tmp_path / "copia.db"
    backup.main(["create", str(copy)])
    before = transactions(sandbox)
    sandbox.unlink()

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert transactions(sandbox) == before


def test_restore_replaces_a_corrupted_database_and_keeps_its_bytes(sandbox, tmp_path):
    old_database()
    copy = tmp_path / "copia.db"
    backup.main(["create", str(copy)])
    before = transactions(sandbox)
    sandbox.write_bytes(b"estragado" * 100)

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert transactions(sandbox) == before
    assert only_backup("antes-de-restaurar-*.db").read_bytes() == b"estragado" * 100


def crashed_database(path: Path) -> list[tuple]:
    """Como depois de uma queda no meio de uma gravação: o `-journal` ainda precisa ser desfeito."""
    old_database()
    source = settings.database_url.removeprefix("sqlite:///")
    before = query(Path(source), "SELECT * FROM transactions ORDER BY id")
    with closing(sqlite3.connect(source)) as connection:
        connection.execute("PRAGMA cache_size=1")
        connection.execute("CREATE TABLE filler (x)")
        connection.commit()
        connection.executemany("INSERT INTO filler VALUES (?)", [("a" * 1000,)] * 200)
        connection.commit()
        connection.execute("UPDATE filler SET x = 'b' || x")
        connection.execute("UPDATE transactions SET description = 'pela metade'")
        files = {end: Path(source + end).read_bytes() for end in ("", "-journal")}
        connection.rollback()
    for end, content in files.items():
        path.with_name(path.name + end).write_bytes(content)
    return before


def test_create_recovers_a_database_left_with_a_journal(sandbox, tmp_path):
    before = crashed_database(sandbox)
    target = tmp_path / "copia.db"

    assert backup.main(["create", str(target)]) == 0

    assert query(target, "SELECT * FROM transactions ORDER BY id") == before


def test_restore_keeps_a_recoverable_copy_of_a_database_with_a_journal(sandbox, tmp_path):
    before = crashed_database(sandbox)
    other = tmp_path / "outro.db"
    copy_of_journal = sandbox.with_name(sandbox.name + "-journal").read_bytes()
    saved = sandbox.read_bytes()
    assert backup.main(["create", str(other)]) == 0
    sandbox.write_bytes(saved)  # o `create` desfez o journal: volta ao estado da queda
    sandbox.with_name(sandbox.name + "-journal").write_bytes(copy_of_journal)

    assert backup.main(["restore", str(other), "--yes"]) == 0

    safety = only_backup("antes-de-restaurar-*.db")
    assert query(safety, "PRAGMA integrity_check") == [("ok",)]
    assert query(safety, "SELECT * FROM transactions ORDER BY id") == before


def assert_refused(sandbox: Path, argv: list[str], capsys, message: str) -> None:
    before = sandbox.read_bytes()
    assert backup.main(argv) == 1
    assert message in capsys.readouterr().err
    assert sandbox.read_bytes() == before
    assert not list(sandbox.parent.glob(".restore-*"))


def test_restore_refuses_an_invalid_file(sandbox, tmp_path, capsys):
    old_database()
    garbage = tmp_path / "lixo.db"
    garbage.write_bytes(b"isto nao e um banco" * 100)
    assert_refused(sandbox, ["restore", str(garbage), "--yes"], capsys, "não é um backup")

    other = tmp_path / "outro.db"
    query(other, "CREATE TABLE x (y)")
    assert_refused(sandbox, ["restore", str(other), "--yes"], capsys, "não é um backup")

    missing = str(tmp_path / "nada.db")
    assert_refused(sandbox, ["restore", missing, "--yes"], capsys, "não existe")
    assert_refused(sandbox, ["restore", str(sandbox), "--yes"], capsys, "próprio banco")


def test_restore_refuses_a_backup_from_a_newer_version(sandbox, tmp_path, capsys):
    old_database()
    newer = tmp_path / "novo.db"
    backup.main(["create", str(newer)])
    query(newer, "UPDATE alembic_version SET version_num = '9999'")

    assert_refused(sandbox, ["restore", str(newer), "--yes"], capsys, "versão mais nova")


def test_restore_needs_the_api_stopped(sandbox, tmp_path, capsys, monkeypatch):
    old_database()
    copy = tmp_path / "copia.db"
    backup.main(["create", str(copy)])
    monkeypatch.setattr(backup, "api_is_running", lambda _port: True)

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "Pare a API")


def test_detects_something_listening_on_the_api_port(monkeypatch):
    monkeypatch.undo()
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen()
        port = server.getsockname()[1]
        assert backup.api_is_running(port)
    assert not backup.api_is_running(port)


class Terminal(io.StringIO):
    def isatty(self) -> bool:
        return True


def test_restore_asks_for_confirmation(sandbox, tmp_path, capsys, monkeypatch):
    old_database()
    copy = tmp_path / "copia.db"
    backup.main(["create", str(copy)])

    monkeypatch.setattr("sys.stdin", io.StringIO("RESTAURAR\n"))
    assert_refused(sandbox, ["restore", str(copy)], capsys, "--yes")

    monkeypatch.setattr("sys.stdin", Terminal("sim\n"))
    assert_refused(sandbox, ["restore", str(copy)], capsys, "cancelada")

    monkeypatch.setattr("sys.stdin", Terminal("RESTAURAR\n"))
    assert backup.main(["restore", str(copy)]) == 0


def test_failed_migration_leaves_the_database_untouched(sandbox, tmp_path, capsys, monkeypatch):
    old_database()
    copy = tmp_path / "copia.db"
    backup.main(["create", str(copy)])
    monkeypatch.setattr(
        backup.subprocess, "run", lambda *a, **k: subprocess.CompletedProcess(a, 1, b"", b"x")
    )

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "migrações")


def test_postgres_url_requires_the_docker_option(monkeypatch, capsys):
    monkeypatch.setattr(settings, "database_url", "postgresql+psycopg://u:p@h/b")

    assert backup.main(["create"]) == 1

    assert "--docker" in capsys.readouterr().err


class FakeDocker:
    """Anota os comandos do Compose e responde como um contêiner responderia."""

    def __init__(self, running: str = "db\nweb\n", revision: str = "0003", fail: str = "") -> None:
        self.running = running
        self.revision = revision
        self.fail = fail
        self.calls: list[str] = []

    def __call__(self, args, **kwargs):
        assert args[:2] == ["docker", "compose"]
        assert kwargs["cwd"] == REPO_ROOT
        line = " ".join(args[2:])
        self.calls.append(line)
        output = ""
        if line.startswith("ps "):
            output = self.running
        elif "--data-only" in line:
            output = (
                f"COPY public.alembic_version (version_num) FROM stdin;\n{self.revision}\n\\.\n"
            )
        elif line.startswith("cp db:"):
            Path(args[-1]).write_bytes(b"PGDMP")
        code = 1 if self.fail and self.fail in line else 0
        return subprocess.CompletedProcess(args, code, output.encode(), b"")

    def index(self, part: str) -> int:
        return next(i for i, line in enumerate(self.calls) if part in line)

    def ran(self, part: str) -> bool:
        return any(part in line for line in self.calls)


@pytest.fixture
def docker(monkeypatch: pytest.MonkeyPatch) -> FakeDocker:
    fake = FakeDocker()
    monkeypatch.setattr(backup_docker, "run", fake)
    return fake


def test_docker_create_dumps_inside_the_container_and_copies_it_out(docker, tmp_path):
    target = tmp_path / "copia.dump"

    assert backup.main(["create", "--docker", str(target)]) == 0

    assert target.read_bytes() == b"PGDMP"
    assert docker.index("pg_dump -Fc") < docker.index("cp db:") < docker.index("rm -f")
    assert not docker.ran("up -d")  # o banco já estava de pé: não mexe no contêiner


def test_docker_restore_migrates_a_new_database_before_swapping(docker, tmp_path):
    source = tmp_path / "copia.dump"
    source.write_bytes(b"PGDMP")

    assert backup.main(["restore", "--docker", str(source), "--yes"]) == 0

    steps = [
        "--data-only",
        "pg_dump -Fc",
        "pg_restore --exit-on-error --no-owner",
        "alembic upgrade head",
        "DELETE FROM sessions; DELETE FROM login_attempts",
        "RENAME TO",
    ]
    assert [docker.index(step) for step in steps] == sorted(docker.index(step) for step in steps)
    assert docker.ran("run --rm --build migrate")
    assert only_backup("antes-de-restaurar-*.dump").read_bytes() == b"PGDMP"


@pytest.mark.parametrize("service", ["api", "migrate"])
def test_docker_restore_needs_the_api_stopped(docker, tmp_path, capsys, service):
    docker.running = f"db\n{service}\n"
    source = tmp_path / "copia.dump"
    source.write_bytes(b"PGDMP")

    assert backup.main(["restore", "--docker", str(source), "--yes"]) == 1

    assert "docker compose stop api" in capsys.readouterr().err
    assert not docker.ran("pg_restore")


def test_docker_restore_keeps_the_current_database_when_the_upgrade_fails(docker, tmp_path, capsys):
    docker.fail = "alembic upgrade head"
    source = tmp_path / "copia.dump"
    source.write_bytes(b"PGDMP")

    assert backup.main(["restore", "--docker", str(source), "--yes"]) == 1

    assert not docker.ran("RENAME TO")
    assert docker.ran("rm -f")


def test_docker_restore_refuses_a_newer_backup(docker, tmp_path, capsys):
    docker.revision = "9999"
    source = tmp_path / "copia.dump"
    source.write_bytes(b"PGDMP")

    assert backup.main(["restore", "--docker", str(source), "--yes"]) == 1

    assert "versão mais nova" in capsys.readouterr().err
    assert not docker.ran("createdb")
