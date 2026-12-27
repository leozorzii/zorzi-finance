"""Modo demo: `uv run python -m app.demo` carrega dados fictícios num banco separado.

Com `--serve`, também sobe a API apontada para esse banco.

Este arquivo só importa o resto do app DENTRO das funções: a configuração e a conexão são criadas
no momento do import, então primeiro é preciso apontar as variáveis de ambiente para a demo.
"""

import argparse
import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_DEMO_DB = BACKEND_DIR / "demo.db"  # fora de data/, e o .gitignore já ignora *.db
# Diferente da 8000 da API normal: assim o front da demo nunca conversa com os seus dados reais.
DEFAULT_PORT = 8010


class DemoRefusedError(Exception):
    """O destino pode ter dados de verdade. A mensagem é para o usuário."""


def check_target(path: Path) -> None:
    """Só deixa passar um arquivo que ainda não existe ou que é um banco da própria demo.

    Não grava nada: um arquivo existente é aberto somente para leitura. Na dúvida, recusa.
    """
    path = path.resolve()
    # O SQLAlchemy decodifica `%XX` e corta no `?`: abriria um arquivo diferente do conferido.
    if "%" in str(path) or "?" in str(path):
        raise DemoRefusedError("o caminho do banco não pode ter os caracteres % ou ?.")
    if path.is_relative_to((REPO_ROOT / "data").resolve()):
        raise DemoRefusedError("a pasta data/ é dos seus dados reais; escolha outro arquivo.")
    if not path.exists():
        return

    # Só aqui: este import cria a conexão, e antes das recusas ele poderia criar a pasta data/.
    from app.demo_load import DEMO_ACCOUNTS

    demo_ids = {account["id"].hex for account in DEMO_ACCOUNTS.values()}
    try:
        connection = sqlite3.connect(f"{path.as_uri()}?mode=ro", uri=True)
        try:
            found = {row[0] for row in connection.execute("SELECT id FROM accounts")}
        finally:
            connection.close()
    except sqlite3.Error:
        found = set()
    if found != demo_ids:
        raise DemoRefusedError(
            f"{path} já existe e não é um banco de demonstração (as contas não são as da demo). "
            "Se ele pode ser descartado, apague o arquivo e rode de novo."
        )


def _point_app_to(path: Path) -> None:
    """Variáveis de ambiente valem mais que o backend/.env (ver `app/core/config.py`)."""
    os.environ["DATABASE_URL"] = f"sqlite:///{path.as_posix()}"
    # Um arquivo que não existe: os nomes pessoais de data/seed.json não entram na demo.
    os.environ["SEED_FILE"] = str(path.with_name("demo-sem-seed-pessoal.json"))
    # As taxas da demo são inventadas e já vêm no banco: nada de consultar o Banco Central.
    os.environ["CDI_FETCH_ENABLED"] = "false"
    # Cookie com outro nome: portas não isolam cookies, e a demo não pode derrubar o seu login.
    os.environ["SESSION_COOKIE_NAME"] = "zorzi_demo_session"
    os.environ["SESSION_COOKIE_SECURE"] = "false"  # HTTP local
    os.environ["TRUST_PROXY"] = "false"
    # A 5174 é a porta que o Vite usa quando a 5173 está ocupada pelo app de verdade.
    os.environ.setdefault(
        "APP_ORIGINS",
        json.dumps([f"http://{h}:{p}" for h in ("localhost", "127.0.0.1") for p in (5173, 5174)]),
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.demo", description="Carrega dados fictícios num banco separado."
    )
    parser.add_argument("--db", type=Path, default=DEFAULT_DEMO_DB, help="arquivo do banco da demo")
    parser.add_argument("--serve", action="store_true", help="sobe a API com o banco da demo")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="porta da API (com --serve)")
    args = parser.parse_args(argv)

    path = args.db.resolve()
    _point_app_to(path)  # antes de qualquer import do app que abra o banco
    try:
        check_target(path)
    except DemoRefusedError as error:
        print(f"Recusado: {error}", file=sys.stderr)
        return 1

    path.parent.mkdir(parents=True, exist_ok=True)
    # Em outro processo, para o Alembic não reconfigurar os logs deste.
    migration = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND_DIR, capture_output=True
    )
    if migration.returncode != 0:
        sys.stderr.write(migration.stderr.decode(errors="replace"))
        print("Não foi possível preparar o banco da demo.", file=sys.stderr)
        return 1

    from app.core.database import SessionLocal, engine
    from app.demo_load import DEMO_LOGIN_TEXT, DEMO_USER, load_demo
    from app.services.clock import today_in_sao_paulo

    with SessionLocal() as session:
        imported = load_demo(session, today_in_sao_paulo())
    print(f"Demo pronta em {path}: {imported} lançamentos novos.", flush=True)
    print(f"Entre no app com o usuário {DEMO_USER} e a senha: {DEMO_LOGIN_TEXT}", flush=True)

    if args.serve:
        import uvicorn

        url = f"http://localhost:{args.port}"
        print(f"API com os dados fictícios em {url}")
        print("Em outro terminal, na pasta frontend (PowerShell):")
        print(f'  $env:API_PROXY_TARGET = "{url}"; npm run dev', flush=True)
        uvicorn.run("app.main:app", host="127.0.0.1", port=args.port, proxy_headers=False)
    engine.dispose()
    return 0


if __name__ == "__main__":
    sys.exit(main())
