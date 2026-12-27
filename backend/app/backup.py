"""Backup e restauração do banco (spec 0015).

    uv run python -m app.backup create [arquivo]
    uv run python -m app.backup restore <arquivo>

Com o Docker Compose (Postgres), acrescente `--docker`. No SQLite o arquivo é `.db`; no Postgres,
`.dump`. Sem um nome, o backup vai para `data/backups/`. Os dois têm dados reais: nunca no git.

`create` copia o banco como ele está, sem olhar o esquema: serve para antes de atualizar.
`restore` prepara tudo num banco à parte (restaura, migra, apaga as sessões) e só no fim troca o
atual, então uma falha no meio não o estraga.

Só importe `app.core.config` aqui: criar a conexão do app poderia criar `data/`.
"""

import argparse
import os
import shutil
import socket
import sqlite3
import subprocess
import sys
import uuid
from contextlib import closing
from datetime import datetime
from pathlib import Path

from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import make_url

from app.core.config import BACKEND_DIR, REPO_ROOT, settings

BACKUP_DIR = REPO_ROOT / "data" / "backups"
DEFAULT_API_PORT = 8000
CONFIRMATION = "RESTAURAR"
# Toda versão do app tem estas tabelas; as outras chegaram depois.
REQUIRED_TABLES = {"alembic_version", "accounts", "transactions"}

NOT_A_BACKUP = "Este arquivo não é um backup do Zorzi Finance, ou está estragado."
NEWER_BACKUP = (
    "O backup é de uma versão mais nova do app (ou não é do Zorzi Finance). "
    "Atualize o código antes de restaurar."
)
MIGRATION_FAILED = "As migrações falharam no banco restaurado. O banco atual não foi alterado."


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


def new_backup_path(prefix: str, suffix: str) -> Path:
    """Um nome ainda livre na pasta de backups."""
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stem = f"{prefix}-{datetime.now():%Y%m%d-%H%M%S}"
    path = BACKUP_DIR / f"{stem}{suffix}"
    number = 1
    while path.exists():
        number += 1
        path = BACKUP_DIR / f"{stem}-{number}{suffix}"
    return path


def target_path(name: Path | None, suffix: str) -> Path:
    """Onde `create` vai gravar. Só as extensões que o git ignora, e nunca por cima."""
    if name is None:
        return new_backup_path("zorzi", suffix)
    path = name.resolve()
    if path.suffix != suffix:
        raise BackupError(f"O backup deste banco precisa terminar em {suffix}.")
    if path.exists():
        raise BackupError(f"O arquivo {path} já existe. Escolha outro nome.")
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def source_path(name: Path, suffix: str) -> Path:
    path = name.resolve()
    if not path.is_file():
        raise BackupError(f"O arquivo {path} não existe.")
    if path.suffix != suffix:
        raise BackupError(f"O backup deste banco precisa terminar em {suffix}.")
    return path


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


def create_sqlite(name: Path | None) -> Path:
    database = database_path()
    if not database.is_file():
        raise BackupError(f"O banco {database} não existe.")
    target = target_path(name, ".db")
    partial = target.with_name(f".partial-{uuid.uuid4().hex}.db")
    try:
        copy_database(database, partial)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)
    return target


def validate_sqlite(path: Path) -> None:
    try:
        with closing(sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)) as connection:
            if connection.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise BackupError(NOT_A_BACKUP)
            tables = {
                row[0]
                for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table'")
            }
            if not REQUIRED_TABLES <= tables:
                raise BackupError(NOT_A_BACKUP)
            row = connection.execute("SELECT version_num FROM alembic_version").fetchone()
    except sqlite3.Error:
        raise BackupError(NOT_A_BACKUP) from None
    check_revision(row[0] if row else "")


def upgrade_sqlite(path: Path) -> None:
    """Em outro processo, apontado para o arquivo à parte (nunca para o banco do .env)."""
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env={**os.environ, "DATABASE_URL": f"sqlite:///{path.as_posix()}"},
        capture_output=True,
    )
    if result.returncode != 0:
        raise BackupError(MIGRATION_FAILED)


def forget_logins(path: Path) -> None:
    """Sessões do backup podem ter sido encerradas depois dele: nenhuma volta a valer."""
    with closing(sqlite3.connect(path)) as connection, connection:
        connection.execute("DELETE FROM sessions")
        connection.execute("DELETE FROM login_attempts")


def is_healthy(path: Path) -> bool:
    try:
        with closing(sqlite3.connect(f"{path.as_uri()}?mode=rw", uri=True)) as connection:
            return connection.execute("PRAGMA quick_check").fetchone() == ("ok",)
    except sqlite3.OperationalError as error:
        if "locked" in str(error):
            raise BackupError("O banco está em uso. Feche o que o estiver usando.") from None
        return False
    except sqlite3.DatabaseError:
        return False


def restore_sqlite(name: Path, port: int, yes: bool) -> str:
    database = database_path()
    source = source_path(name, ".db")
    if database.exists() and source.samefile(database):
        raise BackupError("Este é o próprio banco em uso, não um backup.")
    validate_sqlite(source)
    if api_is_running(port):
        raise BackupError(
            f"Pare a API antes de restaurar (há algo respondendo na porta {port}; "
            "se não for ela, informe a porta da API com --port)."
        )
    confirm(yes)

    database.parent.mkdir(parents=True, exist_ok=True)
    staging = database.parent / f".restore-{uuid.uuid4().hex}.db"
    try:
        copy_database(source, staging)
        upgrade_sqlite(staging)
        forget_logins(staging)

        safety = None
        healthy = database.is_file() and is_healthy(database)
        if database.is_file():
            safety = new_backup_path("antes-de-restaurar", ".db")
            if healthy:
                copy_database(database, safety)
            else:  # estragado: guarda os bytes como estão
                shutil.copyfile(database, safety)

        if healthy:
            # Pela API de backup, que respeita os arquivos auxiliares do SQLite ao lado do banco.
            copy_database(staging, database)
        else:
            for extra in ("-journal", "-wal", "-shm"):
                database.with_name(database.name + extra).unlink(missing_ok=True)
            os.replace(staging, database)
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
        if args.command == "create":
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
