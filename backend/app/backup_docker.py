"""Backup e restauração do Postgres do Docker Compose (`python -m app.backup ... --docker`).

A imagem da API não tem `pg_dump`: tudo roda dentro do contêiner `db`, e os arquivos entram e saem
com `docker compose cp` (um `>` do PowerShell 5.1 estragaria o binário). A restauração monta um
banco novo, migra e só então troca os nomes; restaurar por cima do atual deixaria para trás as
tabelas que o backup antigo não conhece.
"""

import os
import subprocess
import uuid
from pathlib import Path

from app import backup
from app.core.config import REPO_ROOT

run = subprocess.run  # os testes trocam por um dublê
NEW_DATABASE = "zorzi_restore"
OLD_DATABASE = "zorzi_old"
# O usuário e o banco vêm das variáveis do próprio contêiner, lidas pelo `sh`.
DUMP = 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$1"'
PSQL = 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER"'


def _compose(*args: str, capture: bool = False, check: bool = True) -> str:
    """Roda `docker compose` na raiz do repositório. Os erros dele vão direto para o terminal."""
    result = run(
        ["docker", "compose", *args],
        cwd=REPO_ROOT,
        stdout=subprocess.PIPE if capture else None,
    )
    if check and result.returncode != 0:
        raise backup.BackupError(
            "O Docker Compose falhou (veja a mensagem acima). O banco não foi trocado."
        )
    return result.stdout.decode("utf-8", errors="replace") if capture else ""


def _in_db(script: str, *args: str, **options) -> str:
    return _compose("exec", "-T", "db", "sh", "-c", script, "sh", *args, **options)


def _remove(path: str) -> None:
    # Como root: o `cp` pode deixar o arquivo com outro dono, e ele tem dados reais.
    _compose("exec", "-T", "-u", "root", "db", "rm", "-f", path, check=False)


def _running() -> set[str]:
    return set(_compose("ps", "--status", "running", "--services", capture=True).split())


def _start_database() -> None:
    if "db" not in _running():  # já de pé: não recria o contêiner
        _compose("up", "-d", "--wait", "db")


def _temporary() -> str:
    return f"/tmp/zorzi-{uuid.uuid4().hex}.dump"


def _dump_to(target: Path) -> None:
    inside = _temporary()
    partial = target.with_name(f".partial-{uuid.uuid4().hex}.dump")
    try:
        _in_db(DUMP, inside)
        _compose("cp", f"db:{inside}", str(partial))
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)
        _remove(inside)


def create(name: Path | None) -> Path:
    target = backup.target_path(name, ".dump")
    _start_database()
    _dump_to(target)
    return target


def _revision_of(inside: str) -> str:
    """A revisão do Alembic gravada no arquivo, sem restaurar nada."""
    script = 'pg_restore --data-only -t alembic_version -f - "$1"'
    try:
        lines = _in_db(script, inside, capture=True).splitlines()
        start = next(i for i, line in enumerate(lines) if line.startswith("COPY "))
        return lines[start + 1].strip()
    except (backup.BackupError, StopIteration, IndexError):
        raise backup.BackupError(backup.NOT_A_BACKUP) from None


def _drop(database: str) -> None:
    _in_db('dropdb --if-exists --force -U "$POSTGRES_USER" "$1"', database, check=False)


def _build_new_database(inside: str) -> None:
    _drop(NEW_DATABASE)
    _in_db('createdb -U "$POSTGRES_USER" "$1"', NEW_DATABASE)
    _in_db(
        'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1" "$2"',
        NEW_DATABASE,
        inside,
    )
    # A URL (com a senha) é montada dentro do contêiner; só o nome do banco muda.
    upgrade = f'DATABASE_URL="${{DATABASE_URL%/*}}/{NEW_DATABASE}" exec alembic upgrade head'
    try:
        _compose("run", "--rm", "--build", "migrate", "sh", "-c", upgrade)
    except backup.BackupError:
        raise backup.BackupError(backup.MIGRATION_FAILED) from None
    _in_db(f'{PSQL} -d "$1" -c "DELETE FROM sessions; DELETE FROM login_attempts"', NEW_DATABASE)


def _swap() -> None:
    """Os dois nomes mudam num comando só, ou seja, numa transação: tudo ou nada."""
    _drop(OLD_DATABASE)
    _in_db(
        f"{PSQL} -d postgres "
        '-c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity '
        "WHERE datname = '$POSTGRES_DB' AND pid <> pg_backend_pid()\" "
        f'-c "ALTER DATABASE \\"$POSTGRES_DB\\" RENAME TO {OLD_DATABASE}; '
        f'ALTER DATABASE {NEW_DATABASE} RENAME TO \\"$POSTGRES_DB\\""',
        capture=True,
    )
    _drop(OLD_DATABASE)


def restore(name: Path, yes: bool) -> str:
    source = backup.source_path(name, ".dump")
    if _running() & {"api", "migrate"}:
        raise backup.BackupError("Pare a API antes de restaurar: docker compose stop api")
    _start_database()
    inside = _temporary()
    try:
        _compose("cp", str(source), f"db:{inside}")
        _compose("exec", "-T", "-u", "root", "db", "chmod", "644", inside)
        backup.check_revision(_revision_of(inside))
        backup.confirm(yes)
        safety = backup.new_backup_path("antes-de-restaurar", ".dump")
        _dump_to(safety)
        try:
            _build_new_database(inside)
            _swap()
        finally:
            _drop(NEW_DATABASE)
    finally:
        _remove(inside)
    return f"{backup.restored_message(safety)}\nSuba o app de novo: docker compose up -d --build"
