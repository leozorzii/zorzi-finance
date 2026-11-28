"""Configuração do app, lida de variáveis de ambiente / arquivo backend/.env."""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_DB_PATH = REPO_ROOT / "data" / "finance.db"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=BACKEND_DIR / ".env", extra="ignore")

    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    debug: bool = False
    # Origens autorizadas a chamar a API (CORS). Em produção, só o domínio do front.
    cors_origins: list[str] = ["http://localhost:5173"]


settings = Settings()
