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

REAL_RUN = subprocess.run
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
    monkeypatch.setattr(backup, "LOCK_FILE", tmp_path / "restore.lock")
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


PLAN_ID, GOAL_ID = "1" * 32, "2" * 32
GOAL = (
    "INSERT INTO goals (id, scope, kind, period, created_at) "
    f"VALUES ('{GOAL_ID}', 'saving:month:', 'saving', 'month', '2026-12-01 10:00:00')"
)


def test_restore_of_a_backup_from_before_the_plan_imports_keeps_the_goals(sandbox, tmp_path):
    upgrade("0011")
    query(sandbox, GOAL)
    copy = tmp_path / "antigo.db"
    assert backup.main(["create", str(copy)]) == 0
    upgrade("head")

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert query(sandbox, "SELECT id FROM goals") == [(GOAL_ID,)]
    assert query(sandbox, "SELECT count(*) FROM plan_imports") == [(0,)]
    assert query(sandbox, "SELECT count(*) FROM plan_import_goals") == [(0,)]


def test_restore_brings_back_the_plan_imports(sandbox, tmp_path):
    upgrade("head")
    query(sandbox, GOAL)
    query(
        sandbox,
        "INSERT INTO plan_imports (id, filename, year, created_at) "
        f"VALUES ('{PLAN_ID}', 'plano.xlsx', 2027, '2026-12-01 10:00:00')",
    )
    query(
        sandbox,
        "INSERT INTO plan_import_goals (plan_import_id, goal_id, versions) "
        f"VALUES ('{PLAN_ID}', '{GOAL_ID}', '[]')",
    )
    before = query(sandbox, "SELECT * FROM plan_import_goals")
    copy = tmp_path / "plano.db"
    assert backup.main(["create", str(copy)]) == 0
    query(sandbox, "DELETE FROM plan_import_goals")
    query(sandbox, "DELETE FROM plan_imports")

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert query(sandbox, "SELECT * FROM plan_import_goals") == before
    assert query(sandbox, "SELECT id FROM plan_imports") == [(PLAN_ID,)]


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

    copies = list(backup.BACKUP_DIR.glob("antes-de-restaurar-*.db"))
    assert len(copies) == 2  # os bytes como estavam e a cópia feita com o banco travado
    for safety in copies:
        assert query(safety, "PRAGMA integrity_check") == [("ok",)]
        assert query(safety, "SELECT * FROM transactions ORDER BY id") == before


def test_a_write_after_the_raw_copy_is_not_lost(sandbox, tmp_path, monkeypatch):
    crashed_database(sandbox)
    other = tmp_path / "outro.db"
    old = sandbox.read_bytes()
    journal = sandbox.with_name(sandbox.name + "-journal")
    pending = journal.read_bytes()
    assert backup.main(["create", str(other)]) == 0
    sandbox.write_bytes(old)
    journal.write_bytes(pending)
    real = backup.keep_raw

    def write_after(database, extras):
        real(database, extras)
        query(database, "UPDATE transactions SET description = 'gravado no meio'")

    monkeypatch.setattr(backup, "keep_raw", write_after)

    assert backup.main(["restore", str(other), "--yes"]) == 0

    saved = [
        query(copy, "SELECT description FROM transactions")
        for copy in backup.BACKUP_DIR.glob("antes-de-restaurar-*.db")
    ]
    assert [("gravado no meio",)] in saved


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
        backup.subprocess,
        "run",
        lambda args, **k: (
            subprocess.CompletedProcess(args, 1, b"", b"x")
            if args[-1] == "head"
            else REAL_RUN(args, **k)
        ),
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
        self.checks = 0
        self.api_starts_late = False
        self.missing: set[str] = set()
        self.current_tables = ["accounts", "transactions", "alembic_version"]

    def __call__(self, args, **kwargs):
        assert args[:2] == ["docker", "compose"]
        assert kwargs["cwd"] == REPO_ROOT
        line = " ".join(args[2:])
        self.calls.append(line)
        assert kwargs["stderr"] is subprocess.PIPE  # nada do Docker vai direto para o terminal
        output = ""
        if line.startswith("ps "):
            self.checks += 1
            output = self.running
            if self.api_starts_late and self.checks > 2:
                output += "api\n"
        elif "printf" in line:
            output = "zorzi"
        elif "pg_tables" in line:
            output = "\n".join(self.current_tables)
        elif "--list" in line:
            tables = backup.tables_at("0003") - self.missing
            output = "".join(f"1; 0 1 TABLE DATA public {t} zorzi\n" for t in tables)
        elif "--data-only" in line:
            output = (
                f"COPY public.alembic_version (version_num) FROM stdin;\n{self.revision}\n\\.\n"
            )
        elif line.startswith("cp db:"):
            Path(args[-1]).write_bytes(b"PGDMP")
        code = 1 if self.fail and self.fail in line else 0
        return subprocess.CompletedProcess(args, code, output.encode(), b"SEGREDO 123,45")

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
        "pg_restore --exit-on-error --no-owner",
        "alembic upgrade head",
        "DELETE FROM sessions; DELETE FROM login_attempts",
        "RENAME TO",
        "pg_dump -Fc",
        "dropdb",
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


def prepared(tmp_path: Path) -> Path:
    """Banco antigo e um backup dele."""
    old_database()
    copy = tmp_path / "copia.db"
    assert backup.main(["create", str(copy)]) == 0
    return copy


def test_only_one_restore_at_a_time(sandbox, tmp_path, capsys, docker):
    copy = prepared(tmp_path)
    dump = tmp_path / "copia.dump"
    dump.write_bytes(b"PGDMP")

    with backup.restore_lock():
        assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "em andamento")
        assert backup.main(["restore", "--docker", str(dump), "--yes"]) == 1

    assert not docker.calls


@pytest.mark.parametrize("content", [b"carta para alguem" * 100, b""])
def test_restore_never_overwrites_a_file_that_is_not_the_app_database(
    sandbox, tmp_path, capsys, content
):
    copy = prepared(tmp_path)
    sandbox.write_bytes(content)

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "não é um banco")


def test_restore_refuses_another_programs_database(sandbox, tmp_path, capsys):
    copy = prepared(tmp_path)
    sandbox.unlink()
    query(sandbox, "CREATE TABLE contacts (name)")

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "não é um banco")


def test_an_access_error_is_not_mistaken_for_corruption(sandbox, tmp_path, capsys, monkeypatch):
    copy = prepared(tmp_path)

    def fail(_path):
        raise sqlite3.OperationalError("disk I/O error")

    monkeypatch.setattr(backup, "open_current", fail)

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "Não consegui ler")


def test_a_database_in_use_is_left_alone(sandbox, tmp_path, capsys):
    copy = prepared(tmp_path)

    with closing(sqlite3.connect(sandbox, isolation_level=None)) as other:
        other.execute("BEGIN EXCLUSIVE")
        assert backup.main(["restore", str(copy), "--yes"]) == 1

    assert "Não consegui ler" in capsys.readouterr().err
    assert len(transactions(sandbox)) == 1


def test_leftover_journal_without_a_database_stops_the_restore(sandbox, tmp_path, capsys):
    copy = prepared(tmp_path)
    sandbox.unlink()
    journal = sandbox.with_name(sandbox.name + "-journal")
    journal.write_bytes(b"resto")

    assert backup.main(["restore", str(copy), "--yes"]) == 1

    assert not sandbox.exists()
    assert journal.read_bytes() == b"resto"


def test_a_failure_during_the_swap_keeps_the_current_database(
    sandbox, tmp_path, capsys, monkeypatch
):
    copy = prepared(tmp_path)
    before = transactions(sandbox)

    def fail(_staging, _current):
        raise OSError("disco cheio")

    monkeypatch.setattr(backup, "write_over", fail)

    assert backup.main(["restore", str(copy), "--yes"]) == 1

    assert transactions(sandbox) == before


def test_the_current_database_is_locked_during_the_swap(sandbox, tmp_path, monkeypatch):
    copy = prepared(tmp_path)
    real = backup.write_over
    errors = []

    def intrude(staging, current):
        with closing(sqlite3.connect(sandbox, timeout=0)) as other:
            try:
                other.execute("DELETE FROM transactions")
            except sqlite3.OperationalError as error:
                errors.append(str(error))
        real(staging, current)

    monkeypatch.setattr(backup, "write_over", intrude)

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert errors == ["database is locked"]


def test_restore_checks_the_api_again_right_before_the_swap(sandbox, tmp_path, capsys, monkeypatch):
    copy = prepared(tmp_path)
    answers = iter([False, True])
    monkeypatch.setattr(backup, "api_is_running", lambda _port: next(answers))

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "Pare a API")


def test_restore_shows_which_database_will_be_replaced(sandbox, tmp_path, capsys):
    copy = prepared(tmp_path)

    assert backup.main(["restore", str(copy), "--yes"]) == 0

    assert f"substituído: {sandbox.resolve()}" in capsys.readouterr().out


def test_restore_refuses_an_incomplete_backup(sandbox, tmp_path, capsys):
    copy = prepared(tmp_path)
    query(copy, "DROP TABLE rules")

    assert_refused(sandbox, ["restore", str(copy), "--yes"], capsys, "incompleto")


def test_backup_names_are_reserved_so_nothing_is_overwritten():
    first = backup.new_backup_path("zorzi", ".db")
    second = backup.new_backup_path("zorzi", ".db")

    assert first != second and first.exists() and second.exists()
    with pytest.raises(backup.BackupError):
        backup.target_path(first, ".db")


def test_a_failed_create_leaves_no_empty_backup(sandbox, tmp_path, docker):
    docker.fail = "pg_dump"

    assert backup.main(["create", "--docker", str(tmp_path / "x.dump")]) == 1

    assert not (tmp_path / "x.dump").exists()


def restore_dump(tmp_path: Path) -> int:
    source = tmp_path / "copia.dump"
    source.write_bytes(b"PGDMP")
    return backup.main(["restore", "--docker", str(source), "--yes"])


def test_docker_uses_its_own_database_names_on_every_run(docker, tmp_path):
    assert restore_dump(tmp_path) == 0
    assert restore_dump(tmp_path) == 0

    created = [line.split()[-1] for line in docker.calls if "createdb" in line]
    assert len(set(created)) == 2
    dropped = [line.split()[-1] for line in docker.calls if "dropdb" in line]
    assert [name.replace("old", "restore") for name in dropped] == created


def test_docker_drops_nothing_it_did_not_create(docker, tmp_path):
    docker.fail = "createdb"

    assert restore_dump(tmp_path) == 1

    assert not docker.ran("dropdb")


@pytest.mark.parametrize(
    "change, message",
    [
        ({"api_starts_late": True}, "Pare a API"),
        ({"missing": {"rules"}}, "incompleto"),
        ({"current_tables": ["contacts"]}, "não é do Zorzi Finance"),
    ],
)
def test_docker_restore_refuses_without_swapping(docker, tmp_path, capsys, change, message):
    vars(docker).update(change)

    assert restore_dump(tmp_path) == 1

    assert message in capsys.readouterr().err
    assert not docker.ran("RENAME TO")


def test_docker_errors_never_show_what_the_tools_printed(docker, tmp_path, capsys):
    docker.fail = "pg_restore --exit-on-error"

    assert restore_dump(tmp_path) == 1

    printed = capsys.readouterr()
    assert "SEGREDO" not in printed.out + printed.err
    assert docker.ran("dropdb")


def test_docker_safety_dump_is_taken_from_the_database_taken_out_of_use(docker, tmp_path):
    assert restore_dump(tmp_path) == 0

    assert docker.calls[docker.index("pg_dump -Fc")].split()[-1].startswith("zorzi_old_")


def test_docker_swaps_back_when_the_safety_dump_fails(docker, tmp_path):
    docker.fail = "pg_dump"

    assert restore_dump(tmp_path) == 1

    swaps = [line for line in docker.calls if "RENAME TO" in line]
    assert len(swaps) == 2
    assert "RENAME TO zorzi_restore_" in swaps[1] and "ALTER DATABASE zorzi_old_" in swaps[1]
    dropped = [line.split()[-1] for line in docker.calls if "dropdb" in line]
    assert all(name.startswith("zorzi_restore_") for name in dropped)  # o antigo nunca
    assert not list(backup.BACKUP_DIR.glob("*.dump"))


def test_a_finished_dump_survives_a_failing_cleanup(docker, tmp_path, monkeypatch):
    def fail(_path):
        raise OSError("docker sumiu")

    monkeypatch.setattr(backup_docker, "_remove", fail)
    target = tmp_path / "copia.dump"

    assert backup.main(["create", "--docker", str(target)]) == 1

    assert target.read_bytes() == b"PGDMP"
