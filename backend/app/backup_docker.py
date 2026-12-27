"""Backup e restauração do Postgres do Docker Compose (`python -m app.backup ... --docker`).

A imagem da API não tem `pg_dump`: tudo roda dentro do contêiner `db`, e os arquivos entram e saem
com `docker compose cp` (um `>` do PowerShell 5.1 estragaria o binário). A restauração monta um
banco novo, migra e só então troca os nomes; restaurar por cima do atual deixaria para trás as
tabelas que o backup antigo não conhece.

Cada execução usa nomes próprios e só apaga os bancos que ela mesma criou. A saída do Docker nunca
é repassada: um erro do `pg_restore` ou da migração pode citar uma linha com dados seus.
"""

import os
import re
import subprocess
import uuid
from pathlib import Path

from app import backup
from app.core.config import REPO_ROOT

run = subprocess.run  # os testes trocam por um dublê
# O usuário e o banco vêm das variáveis do próprio contêiner, lidas pelo `sh`.
DUMP = 'pg_dump -Fc -U "$POSTGRES_USER" -d "${2:-$POSTGRES_DB}" -f "$1"'
PSQL = 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER"'


def _compose(*args: str, check: bool = True) -> str:
    """Roda `docker compose` na raiz do repositório e devolve a saída."""
    result = run(
        ["docker", "compose", *args],
        cwd=REPO_ROOT,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    if check and result.returncode != 0:
        raise backup.BackupError(
            f"O Docker Compose falhou (`{args[0]}`). Confira se o Docker está ligado e se o .env "
            "existe. O banco não foi trocado."
        )
    return result.stdout.decode("utf-8", errors="replace")


def _in_db(script: str, *args: str, **options) -> str:
    return _compose("exec", "-T", "db", "sh", "-c", script, "sh", *args, **options)


def _remove(path: str) -> None:
    # Como root: o `cp` pode deixar o arquivo com outro dono, e ele tem dados reais.
    _compose("exec", "-T", "-u", "root", "db", "rm", "-f", path, check=False)


def _running() -> set[str]:
    return set(_compose("ps", "--status", "running", "--services").split())


def _start_database() -> None:
    if "db" not in _running():  # já de pé: não recria o contêiner
        _compose("up", "-d", "--wait", "db")


def _temporary() -> str:
    return f"/tmp/zorzi-{uuid.uuid4().hex}.dump"


def _dump_to(target: Path, database: str = "") -> None:
    inside = _temporary()
    partial = target.with_name(f".partial-{uuid.uuid4().hex}.dump")
    try:
        _in_db(DUMP, inside, database)
        _compose("cp", f"db:{inside}", str(partial))
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)
        _remove(inside)


def _fill_reserved(target: Path, database: str = "") -> Path:
    try:
        _dump_to(target, database)
    except BaseException:
        if target.stat().st_size == 0:  # só o nome reservado; um dump pronto nunca é apagado
            target.unlink()
        raise
    return target


def create(name: Path | None) -> Path:
    _start_database()
    return _fill_reserved(backup.target_path(name, ".dump"))


def _revision_of(inside: str) -> str:
    """A revisão do Alembic gravada no arquivo, sem restaurar nada."""
    script = 'pg_restore --data-only -t alembic_version -f - "$1"'
    try:
        lines = _in_db(script, inside).splitlines()
        start = next(i for i, line in enumerate(lines) if line.startswith("COPY "))
        return lines[start + 1].strip()
    except (backup.BackupError, StopIteration, IndexError):
        raise backup.BackupError(backup.NOT_A_BACKUP) from None


def _check_complete(inside: str, revision: str) -> None:
    listing = _in_db('pg_restore --list "$1"', inside)
    found = set(re.findall(r" TABLE DATA public (\S+) ", listing))
    if not backup.tables_at(revision) <= found:
        raise backup.BackupError(backup.INCOMPLETE_BACKUP)


def _current_database() -> str:
    """O nome do banco que será trocado, depois de conferir que é do app (ou está vazio)."""
    name = _in_db('printf %s "$POSTGRES_DB"').strip()
    query = "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
    tables = set(_in_db(f'{PSQL} -tA -d "$POSTGRES_DB" -c "$1"', query).split())
    if tables and not backup.REQUIRED_TABLES <= tables:
        raise backup.BackupError(f"O banco {name} não é do Zorzi Finance. Nada foi alterado.")
    return name


def _check_api_stopped() -> None:
    if _running() & {"api", "migrate"}:
        raise backup.BackupError("Pare a API antes de restaurar: docker compose stop api")


def _drop(database: str) -> None:
    """Só para bancos que esta execução criou."""
    _in_db('dropdb --if-exists --force -U "$POSTGRES_USER" "$1"', database, check=False)


def _fill(database: str, inside: str) -> None:
    _in_db(
        'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d "$1" "$2"', database, inside
    )
    # A URL (com a senha) é montada dentro do contêiner; só o nome do banco muda.
    upgrade = f'DATABASE_URL="${{DATABASE_URL%/*}}/{database}" exec alembic upgrade head'
    try:
        _compose("run", "--rm", "--build", "migrate", "sh", "-c", upgrade)
    except backup.BackupError:
        raise backup.BackupError(backup.MIGRATION_FAILED) from None
    _in_db(f'{PSQL} -d "$1" -c "DELETE FROM sessions; DELETE FROM login_attempts"', database)


def _swap(new: str, old: str) -> None:
    """Os dois nomes mudam num comando só, ou seja, numa transação: tudo ou nada."""
    _in_db(
        f"{PSQL} -d postgres "
        '-c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity '
        "WHERE datname = '$POSTGRES_DB' AND pid <> pg_backend_pid()\" "
        f'-c "ALTER DATABASE \\"$POSTGRES_DB\\" RENAME TO {old}; '
        f'ALTER DATABASE {new} RENAME TO \\"$POSTGRES_DB\\""'
    )


def _save_replaced(new: str, old: str) -> Path:
    """A cópia de segurança sai do banco antigo já renomeado: o app não o alcança mais, então
    nenhuma gravação fica de fora. Se o dump falhar, os nomes voltam ao que eram."""
    try:
        return _fill_reserved(backup.new_backup_path("antes-de-restaurar", ".dump"), old)
    except BaseException:
        try:
            _swap(old, new)
        except backup.BackupError:
            raise backup.BackupError(
                f"A cópia de segurança falhou e os nomes não voltaram. O banco anterior está "
                f"inteiro no Postgres, com o nome {old}: não o apague."
            ) from None
        raise


def restore(name: Path, yes: bool) -> str:
    source = backup.source_path(name, ".dump")
    with backup.restore_lock():
        _check_api_stopped()
        _start_database()
        inside = _temporary()
        try:
            _compose("cp", str(source), f"db:{inside}")
            _compose("exec", "-T", "-u", "root", "db", "chmod", "644", inside)
            revision = _revision_of(inside)
            backup.check_revision(revision)
            _check_complete(inside, revision)
            print(f"Banco que será substituído: {_current_database()} (Postgres do Compose)")
            backup.confirm(yes)

            run_id = uuid.uuid4().hex[:12]
            new, old = f"zorzi_restore_{run_id}", f"zorzi_old_{run_id}"
            _in_db('createdb -U "$POSTGRES_USER" "$1"', new)
            try:
                _fill(new, inside)
                _check_api_stopped()  # pode ter sido ligada enquanto o banco novo era preparado
                print(f"Se isto for interrompido, o banco anterior fica no Postgres com o nome {old}.")
                _swap(new, old)
                safety = _save_replaced(new, old)
            except BaseException:
                _drop(new)
                raise
            _drop(old)
        finally:
            _remove(inside)
    return f"{backup.restored_message(safety)}\nSuba o app de novo: docker compose up -d --build"
