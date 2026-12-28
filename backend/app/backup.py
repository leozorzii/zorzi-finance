"""Backup e restauração do banco (spec 0015).

    uv run python -m app.backup create [arquivo]
    uv run python -m app.backup auto [--keep N] [--once-per-day]
    uv run python -m app.backup restore <arquivo>

Com o Docker Compose (Postgres), acrescente `--docker`. No SQLite o arquivo é `.db`; no Postgres,
`.dump`. Sem um nome, o backup vai para `data/backups/`. Os dois têm dados reais: nunca no git.

`auto` (só SQLite) grava um `auto-*.db` e apaga os automáticos mais antigos. Os outros arquivos da
pasta (manuais e antes-de-restaurar) nunca são apagados.

`create` copia o banco como ele está, sem olhar o esquema: serve para antes de atualizar.
`restore` prepara tudo num banco à parte (restaura, migra, apaga as sessões) e só no fim troca o
atual, então uma falha no meio não o estraga. Ele só grava por cima de um banco que consegue abrir
e reconhecer; um arquivo estragado ou de outra coisa precisa ser tirado do caminho à mão.

Só importe `app.core.config` aqui: criar a conexão do app poderia criar `data/`.
"""

import argparse
import functools
import os
import re
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import uuid
from contextlib import closing, contextmanager
from datetime import datetime
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import make_url

from app.core.config import BACKEND_DIR, settings

BACKUP_DIR = settings.backup_dir.resolve()
DEFAULT_KEEP = 14
# Só o que `auto` cria: auto-AAAAMMDD-HHMMSS.db (com -N se o nome já existia).
AUTO_NAME = re.compile(r"auto-(\d{8}-\d{6})(?:-(\d+))?\.db")
DEFAULT_API_PORT = 8000
CONFIRMATION = "RESTAURAR"
# Uma restauração por vez, seja qual for a cópia do repositório. O arquivo não guarda nada.
LOCK_FILE = Path(tempfile.gettempdir()) / "zorzi-restore.lock"
# Toda versão do app tem estas tabelas; as outras chegaram depois.
REQUIRED_TABLES = {"alembic_version", "accounts", "transactions"}

NOT_A_BACKUP = "Este arquivo não é um backup do Zorzi Finance, ou está estragado."
NEWER_BACKUP = (
    "O backup é de uma versão mais nova do app (ou não é do Zorzi Finance). "
    "Atualize o código antes de restaurar."
)
MIGRATION_FAILED = "As migrações falharam no banco restaurado. O banco atual não foi alterado."
INCOMPLETE_BACKUP = "O backup está incompleto: faltam tabelas. Nada foi alterado."
NOT_APP_DATABASE = (
    "O arquivo no lugar do banco não é um banco do Zorzi Finance, ou está estragado. Nada foi "
    "alterado. Mova o arquivo (e os terminados em -journal e -wal) para outra pasta e restaure "
    "de novo."
)
UNREADABLE_DATABASE = (
    "Não consegui ler o banco atual (em uso, sem permissão ou erro de disco). Nada foi alterado."
)
LEFTOVERS = (
    "O banco não existe, mas há um arquivo -journal ou -wal ao lado dele. Mova-o para outra "
    "pasta antes de restaurar."
)


class BackupError(Exception):
    """Mensagem pronta para o terminal."""


def migrations() -> ScriptDirectory:
    """As migrações que este código conhece."""
    config = Config()
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    return ScriptDirectory.from_config(config)


def check_revision(revision: str) -> None:
    if revision not in {script.revision for script in migrations().walk_revisions()}:
        raise BackupError(NEWER_BACKUP)


def reserve(path: Path) -> None:
    """Cria o arquivo vazio só se o nome estiver livre, num passo só: ninguém é sobrescrito."""
    with path.open("xb"):
        pass


def new_backup_path(prefix: str, suffix: str) -> Path:
    """Um nome novo na pasta de backups, já reservado."""
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stem = f"{prefix}-{datetime.now():%Y%m%d-%H%M%S}"
    path = BACKUP_DIR / f"{stem}{suffix}"
    number = 1
    while True:
        try:
            reserve(path)
            return path
        except FileExistsError:
            number += 1
            path = BACKUP_DIR / f"{stem}-{number}{suffix}"


def target_path(name: Path | None, suffix: str) -> Path:
    """Onde `create` vai gravar, já reservado. Só as extensões que o git ignora."""
    if name is None:
        return new_backup_path("zorzi", suffix)
    path = name.resolve()
    if path.suffix != suffix:
        raise BackupError(f"O backup deste banco precisa terminar em {suffix}.")
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        reserve(path)
    except FileExistsError:
        raise BackupError(f"O arquivo {path} já existe. Escolha outro nome.") from None
    return path


def source_path(name: Path, suffix: str) -> Path:
    path = name.resolve()
    if not path.is_file():
        raise BackupError(f"O arquivo {path} não existe.")
    if path.suffix != suffix:
        raise BackupError(f"O backup deste banco precisa terminar em {suffix}.")
    return path


@contextmanager
def restore_lock():
    """Um lock do próprio SQLite: o sistema o solta sozinho se o processo morrer."""
    with closing(sqlite3.connect(LOCK_FILE, timeout=0, isolation_level=None)) as connection:
        try:
            connection.execute("BEGIN EXCLUSIVE")
        except sqlite3.OperationalError:
            raise BackupError("Já há uma restauração em andamento. Espere ela terminar.") from None
        yield


def confirm(skip: bool) -> None:
    if skip:
        return
    if not sys.stdin.isatty():
        raise BackupError("Sem terminal para confirmar. Para restaurar mesmo assim, use --yes.")
    print("A restauração troca o banco atual pelo do backup (uma cópia do atual é guardada).")
    if input(f"Digite {CONFIRMATION} para continuar: ").strip() != CONFIRMATION:
        raise BackupError("Restauração cancelada.")


# --- SQLite ---


def database_path() -> Path:
    url = make_url(settings.database_url)
    if url.get_backend_name() != "sqlite" or not url.database:
        raise BackupError(
            "O banco configurado não é um arquivo SQLite. Para o Postgres do Compose, use --docker."
        )
    return Path(url.database).resolve()


def copy_database(source: Path, target: Path) -> None:
    """Cópia consistente pela API de backup do SQLite, mesmo com o banco em uso."""
    # `rw` não cria arquivo (um caminho errado não vira um banco vazio), mas deixa o SQLite
    # desfazer o que uma queda deixou no `-journal`, o que `ro` não consegue.
    with closing(sqlite3.connect(f"{source.as_uri()}?mode=rw", uri=True)) as origin:
        with closing(sqlite3.connect(target)) as destination:
            origin.backup(destination)


def create_sqlite(name: Path | None, prefix: str = "zorzi") -> Path:
    database = database_path()
    if not database.is_file():
        raise BackupError(f"O banco {database} não existe.")
    target = new_backup_path(prefix, ".db") if name is None else target_path(name, ".db")
    partial = target.with_name(f".partial-{uuid.uuid4().hex}.db")
    try:
        copy_database(database, partial)
        os.replace(partial, target)
    except BaseException:
        target.unlink(missing_ok=True)  # o nome reservado
        raise
    finally:
        partial.unlink(missing_ok=True)
    return target


def automatic_backups() -> list[Path]:
    """Os de `auto`, do mais antigo ao mais novo. Um vazio é sobra de um processo morto."""
    found = []
    for path in BACKUP_DIR.glob("auto-*.db"):
        match = AUTO_NAME.fullmatch(path.name)
        if match and path.is_file() and path.stat().st_size > 0:
            found.append(((match[1], int(match[2] or 1)), path))
    return [path for _, path in sorted(found)]


def prune(keep: int, newest: Path | None) -> None:
    """Deixa `keep` automáticos. O recém-criado fica mesmo que o relógio tenha voltado."""
    others = [path for path in automatic_backups() if path != newest]
    room = keep - (newest is not None)
    for path in others[: max(len(others) - room, 0)]:
        try:
            path.unlink()
        except OSError:
            print(f"Não consegui apagar o backup antigo {path}.", file=sys.stderr)


def check_copy(path: Path) -> None:
    """Um banco estragado ou zerado não pode, dia após dia, tomar o lugar dos backups bons."""
    try:
        with closing(sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)) as connection:
            healthy = connection.execute("PRAGMA quick_check").fetchone() == ("ok",)
            healthy = healthy and REQUIRED_TABLES <= table_names(connection)
    except sqlite3.Error:
        healthy = False
    if not healthy:
        path.unlink()
        raise BackupError(
            "O banco atual está estragado ou não é do Zorzi Finance. Os backups antigos ficaram."
        )


def auto_sqlite(keep: int, once_per_day: bool) -> str:
    if make_url(settings.database_url).get_backend_name() != "sqlite":
        raise BackupError("O backup automático é só para o SQLite. No Postgres, use create.")
    today = f"auto-{datetime.now():%Y%m%d}-"
    if once_per_day and any(path.name.startswith(today) for path in automatic_backups()):
        return "O backup automático de hoje já existe."
    path = create_sqlite(None, prefix="auto")
    check_copy(path)
    prune(keep, newest=path)
    return f"Backup automático gravado em {path}."


def positive(value: str) -> int:
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("precisa ser 1 ou mais")
    return number


def table_names(connection: sqlite3.Connection) -> set[str]:
    rows = connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
    return {name for (name,) in rows}


def upgrade_sqlite(path: Path, revision: str = "head") -> None:
    """Em outro processo, apontado para o arquivo dado (nunca para o banco do .env)."""
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", revision],
        cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": f"sqlite:///{path.as_posix()}"},
        capture_output=True,
    )
    if result.returncode != 0:
        raise BackupError(MIGRATION_FAILED)


@functools.cache
def tables_at(revision: str) -> frozenset[str]:
    """As tabelas que um banco nessa revisão tem, segundo as próprias migrações."""
    with tempfile.TemporaryDirectory() as folder:
        empty = Path(folder) / "schema.db"
        upgrade_sqlite(empty, revision)
        with closing(sqlite3.connect(empty)) as connection:
            return frozenset(table_names(connection))


def validate_sqlite(path: Path) -> None:
    try:
        with closing(sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)) as connection:
            if connection.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise BackupError(NOT_A_BACKUP)
            tables = table_names(connection)
            if not REQUIRED_TABLES <= tables:
                raise BackupError(NOT_A_BACKUP)
            row = connection.execute("SELECT version_num FROM alembic_version").fetchone()
    except sqlite3.Error:
        raise BackupError(NOT_A_BACKUP) from None
    revision = row[0] if row else ""
    check_revision(revision)
    if not tables_at(revision) <= tables:
        raise BackupError(INCOMPLETE_BACKUP)


def forget_logins(path: Path) -> None:
    """Sessões do backup podem ter sido encerradas depois dele: nenhuma volta a valer."""
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute("DELETE FROM sessions")
        connection.execute("DELETE FROM login_attempts")


def open_current(path: Path) -> sqlite3.Connection:
    return sqlite3.connect(f"{path.as_uri()}?mode=rw", uri=True, timeout=1, isolation_level=None)


@contextmanager
def locked_current(path: Path):
    """O banco atual, travado só para nós até a troca terminar, e conferido."""
    if path.is_file() and path.stat().st_size == 0:  # o SQLite escreveria nele só de travar
        raise BackupError(NOT_APP_DATABASE)
    try:
        connection = open_current(path)
    except sqlite3.Error:
        raise BackupError(UNREADABLE_DATABASE) from None
    with closing(connection):
        try:
            connection.execute("PRAGMA locking_mode = EXCLUSIVE")  # o lock não sai no COMMIT
            connection.execute("BEGIN EXCLUSIVE")
            connection.execute("COMMIT")
            healthy = connection.execute("PRAGMA quick_check").fetchone() == ("ok",)
            recognized = healthy and REQUIRED_TABLES <= table_names(connection)
        except sqlite3.Error as error:
            code = getattr(error, "sqlite_errorcode", 0) & 0xFF
            damaged = code in (sqlite3.SQLITE_CORRUPT, sqlite3.SQLITE_NOTADB)
            raise BackupError(NOT_APP_DATABASE if damaged else UNREADABLE_DATABASE) from None
        if not recognized:
            raise BackupError(NOT_APP_DATABASE)
        yield connection


def write_over(staging: Path, current: sqlite3.Connection) -> None:
    """Pela API de backup, numa transação: se falhar, o banco atual fica como estava."""
    with closing(sqlite3.connect(staging)) as new:
        new.backup(current)


def keep_raw(database: Path, extras: list[str]) -> Path:
    """Copia os bytes do banco e dos auxiliares juntos, antes de o SQLite abrir qualquer um."""
    safety = new_backup_path("antes-de-restaurar", ".db")
    shutil.copyfile(database, safety)
    for extra in extras:
        target = safety.with_name(safety.name + extra)
        reserve(target)
        shutil.copyfile(database.with_name(database.name + extra), target)
    return safety


def install(staging: Path, database: Path, port: int) -> Path | None:
    """Põe o banco preparado no lugar do atual e devolve a cópia de segurança."""
    extras = [
        end for end in ("-journal", "-wal") if database.with_name(database.name + end).exists()
    ]
    if not database.exists():
        if extras:
            raise BackupError(LEFTOVERS)
        check_api_stopped(port)
        os.replace(staging, database)
        return None
    # Com auxiliares, abrir o banco já o modifica (o SQLite desfaz o que ficou pela metade): guarda
    # também os bytes como estavam.
    if extras:
        keep_raw(database, extras)
    with locked_current(database) as current:
        check_api_stopped(port)  # pode ter sido ligada enquanto o backup era preparado
        # Com o banco já travado: nada que entre aqui fica de fora da cópia.
        safety = new_backup_path("antes-de-restaurar", ".db")
        with closing(sqlite3.connect(safety)) as copy:
            current.backup(copy)
        write_over(staging, current)
    return safety


def check_api_stopped(port: int) -> None:
    if api_is_running(port):
        raise BackupError(
            f"Pare a API antes de restaurar (há algo respondendo na porta {port}; "
            "se não for ela, informe a porta da API com --port)."
        )


def restore_sqlite(name: Path, port: int, yes: bool) -> str:
    database = database_path()
    source = source_path(name, ".db")
    if database.exists() and source.samefile(database):
        raise BackupError("Este é o próprio banco em uso, não um backup.")
    with restore_lock():
        validate_sqlite(source)
        check_api_stopped(port)
        print(f"Banco que será substituído: {database}")
        confirm(yes)

        database.parent.mkdir(parents=True, exist_ok=True)
        staging = database.parent / f".restore-{uuid.uuid4().hex}.db"
        try:
            copy_database(source, staging)
            upgrade_sqlite(staging)
            forget_logins(staging)
            safety = install(staging, database, port)
        finally:
            staging.unlink(missing_ok=True)
    return restored_message(safety)


def api_is_running(port: int) -> bool:
    """Uma API parada num SQLite não trava o arquivo, então perguntamos à porta dela."""
    try:
        with socket.create_connection(("localhost", port), timeout=1):
            return True
    except OSError:
        return False


def restored_message(safety: Path | None) -> str:
    lines = ["Banco restaurado e atualizado. Todas as sessões foram encerradas."]
    if safety:
        lines.append(f"O banco anterior está guardado em {safety}.")
    lines.append(
        "A senha voltou a ser a do backup. Se ele for anterior ao login, rode create-user."
    )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    from app import backup_docker  # importa este módulo de volta

    parser = argparse.ArgumentParser(
        prog="python -m app.backup", description="Backup e restauração do banco."
    )
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create", help="grava um backup")
    create.add_argument("file", type=Path, nargs="?", help="padrão: data/backups/")
    auto = commands.add_parser("auto", help="backup com retenção (só SQLite)")
    auto.add_argument(
        "--keep", type=positive, default=DEFAULT_KEEP, help="quantos automáticos guardar"
    )
    auto.add_argument("--once-per-day", action="store_true", help="não repete o backup de hoje")
    restore = commands.add_parser("restore", help="troca o banco atual pelo do backup")
    restore.add_argument("file", type=Path)
    restore.add_argument("--yes", action="store_true", help="não pede confirmação")
    restore.add_argument(
        "--port", type=int, default=DEFAULT_API_PORT, help="porta da API, para ver se está parada"
    )
    for command in (create, restore):
        command.add_argument("--docker", action="store_true", help="o Postgres do Docker Compose")
    args = parser.parse_args(argv)

    try:
        if args.command == "auto":
            message = auto_sqlite(args.keep, args.once_per_day)
        elif args.command == "create":
            create_backup = backup_docker.create if args.docker else create_sqlite
            path = create_backup(args.file)
            message = f"Backup gravado em {path}. Ele tem seus dados reais: guarde com cuidado."
        elif args.docker:
            message = backup_docker.restore(args.file, args.yes)
        else:
            message = restore_sqlite(args.file, args.port, args.yes)
    except BackupError as error:
        print(error, file=sys.stderr)
        return 1
    except (OSError, sqlite3.Error) as error:
        print(f"Não foi possível concluir: {error}", file=sys.stderr)
        return 1
    print(message)
    return 0


if __name__ == "__main__":
    # Pelo nome do pacote, para o `backup_docker` enxergar as mesmas classes (BackupError).
    from app.backup import main as run_main

    raise SystemExit(run_main())
