import logging
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app.core.config import Settings, settings
from app.core.database import SessionLocal
from app.core.gate import AccessGate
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
    nutrition,
    plan_imports,
    reports,
    rule_runs,
    rules,
    transactions,
    workouts,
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


async def unhandled_error(_request: Request, _error: Exception) -> JSONResponse:
    """O 500 é montado por fora dos middlewares, então o `no-store` vai aqui."""
    return JSONResponse(
        {"detail": "O servidor falhou ao processar o pedido."},
        status_code=500,
        headers={"Cache-Control": "no-store"},
    )


def create_app(config: Settings = settings) -> FastAPI:
    app = FastAPI(
        title="Zorzi Finance",
        lifespan=lifespan,
        # A documentação só existe em desenvolvimento, e ainda assim pede sessão.
        docs_url="/docs" if config.debug else None,
        redoc_url="/redoc" if config.debug else None,
        openapi_url="/openapi.json" if config.debug else None,
    )
    app.state.session_factory = SessionLocal
    app.state.clock = auth.get_now
    app.add_exception_handler(Exception, unhandled_error)

    # O último adicionado é o primeiro a ver o pedido: no-store, Host, CORS e então o porteiro.
    app.add_middleware(AccessGate, config=config)
    if config.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=config.cors_origins,
            allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
            allow_headers=["*"],
        )
    app.add_middleware(
        TrustedHostMiddleware, allowed_hosts=config.allowed_hosts, www_redirect=False
    )
    app.add_middleware(NoStoreMiddleware)

    for module in (
        health,
        auth,
        accounts,
        categories,
        transactions,
        imports,
        installments,
        bill_links,
        dashboard,
        goals,
        plan_imports,
        fixed_expenses,
        investments,
        reports,
        rules,
        rule_runs,
        workouts,
        nutrition,
    ):
        app.include_router(module.router)
    return app


app = create_app()
