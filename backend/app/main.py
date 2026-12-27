import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.no_store import NoStoreMiddleware
from app.routers import (
    accounts,
    auth,
    bill_links,
    categories,
    dashboard,
    fixed_expenses,
    goals,
    health,
    imports,
    installments,
    investments,
    plan_imports,
    reports,
    rule_runs,
    rules,
    transactions,
)
from app.seed import load_goals, load_known_people, seed_defaults

logger = logging.getLogger("zorzi")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None]:
    """Garante categorias e regras iniciais (idempotente)."""
    try:
        with SessionLocal() as session:
            seed_defaults(
                session,
                known_people=load_known_people(settings.seed_file),
                goals=load_goals(settings.seed_file),
            )
    except SQLAlchemyError:
        logger.warning("Banco sem tabelas? Rode `uv run alembic upgrade head` e reinicie a API.")
    yield


app = FastAPI(title="Zorzi Finance", lifespan=lifespan)

# CORS restrito às origens configuradas (padrão: só o front local).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["*"],
)

app.add_middleware(NoStoreMiddleware, prefix="/auth/")

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(accounts.router)
app.include_router(categories.router)
app.include_router(transactions.router)
app.include_router(imports.router)
app.include_router(installments.router)
app.include_router(bill_links.router)
app.include_router(dashboard.router)
app.include_router(goals.router)
app.include_router(plan_imports.router)
app.include_router(fixed_expenses.router)
app.include_router(investments.router)
app.include_router(reports.router)
app.include_router(rules.router)
app.include_router(rule_runs.router)
