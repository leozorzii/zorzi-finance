"""Cria o usuário do app e redefine a senha, pelo terminal.

    uv run python -m app.auth create-user
    uv run python -m app.auth reset-password

A senha é digitada sem aparecer na tela. Em scripts (demo, e2e), mande-a pela entrada padrão, em
UTF-8, com `--password-stdin`; nunca como argumento, que fica no histórico do terminal. O pipe do
Windows PowerShell 5.1 estraga acentos: lá, prefira o modo interativo.
"""

import argparse
import getpass
import sys

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.models import LoginAttempt, User
from app.services import login_sessions, passwords

ALREADY_EXISTS = "Já existe um usuário. Para trocar a senha, use reset-password."


class CommandError(Exception):
    """Mensagem pronta para o terminal."""


def _read_password(from_stdin: bool) -> str:
    if from_stdin:
        try:
            text = sys.stdin.buffer.read().decode("utf-8-sig")
        except UnicodeDecodeError:
            raise CommandError("A senha recebida não está em UTF-8.") from None
        password = text.removesuffix("\n").removesuffix("\r")
    else:
        if not sys.stdin.isatty():
            raise CommandError("Sem terminal para digitar a senha. Use --password-stdin.")
        password = getpass.getpass("Senha: ")
        if getpass.getpass("Repita a senha: ") != password:
            raise CommandError("As senhas não são iguais.")
    try:
        passwords.check_new_password(password)
    except passwords.InvalidPassword as error:
        raise CommandError(str(error)) from None
    return password


def _create_user(session: Session, username: str | None, from_stdin: bool) -> str:
    if session.scalar(select(User.id).limit(1)) is not None:
        raise CommandError(ALREADY_EXISTS)
    if username is None:
        if from_stdin or not sys.stdin.isatty():
            raise CommandError("Informe --username (e --password-stdin fora de um terminal).")
        username = input("Usuário: ")
    username = username.strip()
    if not 1 <= len(username) <= 64:
        raise CommandError("O nome de usuário precisa ter entre 1 e 64 caracteres.")
    password = _read_password(from_stdin)
    session.add(User(name=username, password_hash=passwords.hash_password(password)))
    try:
        session.commit()
    except IntegrityError:  # outro create-user gravou entre a conferência e aqui
        raise CommandError(ALREADY_EXISTS) from None
    return f"Usuário {username} criado."


def _reset_access(session: Session, from_stdin: bool) -> str:
    user = session.scalars(select(User)).first()
    if user is None:
        raise CommandError("Ainda não há usuário. Use create-user.")
    user.password_hash = passwords.hash_password(_read_password(from_stdin))
    session.flush()  # o usuário primeiro: é a linha que um login simultâneo trava
    login_sessions.close_all(session, user.id)
    session.execute(delete(LoginAttempt))  # destrava o limite de tentativas
    session.commit()
    return f"Senha de {user.name} redefinida. Todas as sessões foram encerradas."


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.auth", description="Usuário do app.")
    commands = parser.add_subparsers(dest="command", required=True)
    create = commands.add_parser("create-user", help="cria o usuário")
    create.add_argument("--username")
    reset = commands.add_parser("reset-password", help="redefine a senha e encerra as sessões")
    for command in (create, reset):
        command.add_argument(
            "--password-stdin", action="store_true", help="lê a senha da entrada padrão"
        )
    args = parser.parse_args(argv)

    try:
        with SessionLocal() as session:
            if args.command == "create-user":
                message = _create_user(session, args.username, args.password_stdin)
            else:
                message = _reset_access(session, args.password_stdin)
    except CommandError as error:
        print(error, file=sys.stderr)
        return 1
    except SQLAlchemyError:
        # A mensagem original pode trazer o hash da senha entre os parâmetros.
        print("Erro no banco. Rodou `uv run alembic upgrade head`?", file=sys.stderr)
        return 1
    print(message)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
