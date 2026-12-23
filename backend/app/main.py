import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR, settings
from app.core.database import SessionLocal, get_session
from app.routers import accounts, categories, dashboard, imports, rules, transactions
from app.seed import load_known_people, seed_defaults

logger = logging.getLogger("zorzi")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    """Garante categorias e regras iniciais (idempotente)."""
    try:
        with SessionLocal() as session:
            seed_defaults(session, known_people=load_known_people(settings.seed_file))
    except SQLAlchemyError:
        logger.warning("Banco sem tabelas? Rode `uv run alembic upgrade head` e reinicie a API.")
    yield


app = FastAPI(title="Zorzi Finance", lifespan=lifespan)

# CORS restrito às origens configuradas (padrão: só o front local).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"],
    allow_headers=["*"],
)

app.include_router(accounts.router)
app.include_router(categories.router)
app.include_router(dashboard.router)
app.include_router(transactions.router)
app.include_router(imports.router)
app.include_router(rules.router)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/ready")
def ready(session: Session = Depends(get_session)) -> dict[str, str]:
    try:
        session.execute(text("SELECT 1"))
        current = MigrationContext.configure(session.connection()).get_current_heads()
        expected = ScriptDirectory.from_config(Config(str(BACKEND_DIR / "alembic.ini"))).get_heads()
        if set(current) == set(expected):
            return {"status": "ok"}
    except SQLAlchemyError:
        pass
    raise HTTPException(503, "Banco indisponível ou migrações pendentes.")
