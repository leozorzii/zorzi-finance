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
    # Dados pessoais do seed (pessoas conhecidas etc.); fica em data/, fora do git.
    seed_file: Path = REPO_ROOT / "data" / "seed.json"
    # Busca as taxas do CDI no Banco Central. A demo e o e2e desligam: nada de rede.
    cdi_fetch_enabled: bool = True
    # Origens autorizadas a chamar a API (CORS). Em produção, só o domínio do front.
    cors_origins: list[str] = ["http://localhost:5173"]
    # Login. A demo usa outro nome de cookie, porque portas diferentes não isolam cookies.
    session_cookie_name: str = "zorzi_session"
    # `false` só para HTTP local: com `true`, o navegador só manda o cookie por HTTPS.
    session_cookie_secure: bool = True
    # `true` só atrás do nginx (Compose): o IP do cliente passa a vir do cabeçalho X-Real-IP.
    trust_proxy: bool = False


settings = Settings()
