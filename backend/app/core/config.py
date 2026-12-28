"""Configuração do app, lida de variáveis de ambiente / arquivo backend/.env."""

from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_DB_PATH = REPO_ROOT / "data" / "finance.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    debug: bool = False
    # Onde `python -m app.backup` grava quando não recebe um nome.
    backup_dir: Path = REPO_ROOT / "data" / "backups"
    # Dados pessoais do seed (pessoas conhecidas etc.); fica em data/, fora do git.
    seed_file: Path = REPO_ROOT / "data" / "seed.json"
    # Busca as taxas do CDI no Banco Central. A demo e o e2e desligam: nada de rede.
    cdi_fetch_enabled: bool = True
    # Endereços do front: só eles podem mandar pedidos que gravam (proteção contra CSRF).
    # No .env, as listas são JSON: APP_ORIGINS=["https://meu.dominio"]
    app_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    # Nomes pelos quais a API aceita ser chamada (cabeçalho Host). `api` é o nome no Compose.
    allowed_hosts: list[str] = ["localhost", "127.0.0.1", "api"]
    # CORS: só se o front ficar em outra origem. Vite e nginx repassam /api, então fica vazio.
    cors_origins: list[str] = []
    # Login. A demo usa outro nome de cookie, porque portas diferentes não isolam cookies.
    session_cookie_name: str = "zorzi_session"
    # `false` só para HTTP local: com `true`, o navegador só manda o cookie por HTTPS.
    session_cookie_secure: bool = True
    # `true` só atrás do nginx (Compose): o IP do cliente passa a vir do cabeçalho X-Real-IP.
    trust_proxy: bool = False

    @field_validator("app_origins", "allowed_hosts", "cors_origins")
    @classmethod
    def _no_wildcard(cls, values: list[str]) -> list[str]:
        if any("*" in value for value in values):
            raise ValueError("liste os endereços um a um; `*` não é aceito")
        return values


settings = Settings()
