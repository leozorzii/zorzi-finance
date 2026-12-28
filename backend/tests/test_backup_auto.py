"""Backup automático com retenção. Só bancos e pastas temporários."""

import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

import pytest

from app import backup
from app.core.config import REPO_ROOT, Settings, settings


@pytest.fixture(autouse=True)
def database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "finance.db"
    monkeypatch.setattr(settings, "database_url", f"sqlite:///{path.as_posix()}")
    monkeypatch.setattr(backup, "BACKUP_DIR", tmp_path / "backups")
    with closing(sqlite3.connect(path)) as connection:
        for table in sorted(backup.REQUIRED_TABLES):
            connection.execute(f"CREATE TABLE {table} (id TEXT)")
    return path


def put(name: str, content: bytes = b"x") -> Path:
    backup.BACKUP_DIR.mkdir(exist_ok=True)
    path = backup.BACKUP_DIR / name
    path.write_bytes(content)
    return path


def names() -> set[str]:
    return {path.name for path in backup.BACKUP_DIR.iterdir()}


def created(before: set[str]) -> str:
    (name,) = names() - before
    return name


def test_auto_creates_a_copy_named_apart_from_the_manual_ones(capsys):
    assert backup.main(["auto"]) == 0

    (name,) = names()
    assert name.startswith("auto-") and name.endswith(".db")
    with closing(sqlite3.connect(backup.BACKUP_DIR / name)) as copy:
        assert copy.execute("SELECT count(*) FROM accounts").fetchone() == (0,)


def test_retention_keeps_the_newest_and_only_deletes_automatic_backups():
    others = {
        "zorzi-20200101-000000.db",
        "antes-de-restaurar-20200101-000000.db",
        "auto-20200101-000000.dump",
        "auto-20200101-000000.db.bak",
        "auto-minha-copia.db",
    }
    for name in others:
        put(name)
    for day in (1, 2, 3):
        put(f"auto-202001{day:02}-120000.db")
    before = names()

    assert backup.main(["auto", "--keep", "2"]) == 0

    new = created(before - {"auto-20200101-120000.db", "auto-20200102-120000.db"})
    assert names() == others | {"auto-20200103-120000.db", new}


def test_same_second_copies_are_ordered_by_their_number():
    for suffix in ("", "-2", "-10"):
        put(f"auto-20990101-120000{suffix}.db")

    backup.prune(keep=2, newest=None)

    assert names() == {"auto-20990101-120000-2.db", "auto-20990101-120000-10.db"}


def test_the_new_backup_survives_even_with_a_clock_set_back():
    put("auto-20990101-120000.db")
    before = names()

    assert backup.main(["auto", "--keep", "1"]) == 0

    assert names() == {created(before - {"auto-20990101-120000.db"})}


def test_empty_leftovers_do_not_count():
    put("auto-20990102-120000.db", b"")
    put("auto-20200101-120000.db")
    before = names()

    assert backup.main(["auto", "--keep", "2", "--once-per-day"]) == 0

    assert created(before)  # o vazio não vale como backup de hoje, nem tira o antigo


def test_once_per_day_skips_when_today_has_one(capsys):
    put(f"auto-{datetime.now():%Y%m%d}-000001.db")

    assert backup.main(["auto", "--once-per-day"]) == 0

    assert len(names()) == 1
    assert "hoje" in capsys.readouterr().out


def test_keep_must_be_at_least_one():
    with pytest.raises(SystemExit):
        backup.main(["auto", "--keep", "0"])


def test_a_damaged_database_deletes_nothing(database, capsys):
    put("auto-20200101-120000.db")
    database.write_bytes(b"isto nao e um banco" * 100)

    assert backup.main(["auto", "--keep", "1"]) == 1

    assert names() == {"auto-20200101-120000.db"}


def test_an_empty_database_deletes_nothing(database, capsys):
    put("auto-20200101-120000.db")
    database.unlink()
    sqlite3.connect(database).close()

    assert backup.main(["auto", "--keep", "1"]) == 1

    assert names() == {"auto-20200101-120000.db"}


def test_a_file_that_cannot_be_deleted_is_only_a_warning(monkeypatch, capsys):
    put("auto-20200101-120000.db")

    def locked(_self, missing_ok=False):
        raise PermissionError

    monkeypatch.setattr(Path, "unlink", locked)
    backup.prune(keep=0, newest=None)

    assert "Não consegui apagar" in capsys.readouterr().err


def test_the_backup_folder_is_configurable(tmp_path):
    assert Settings(_env_file=None).backup_dir == REPO_ROOT / "data" / "backups"
    assert Settings(_env_file=None, backup_dir=tmp_path).backup_dir == tmp_path
