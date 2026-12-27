from functools import lru_cache

from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.config import BACKEND_DIR
from app.core.database import get_session

router = APIRouter(tags=["health"])


@router.get("/health")
def health() -> dict[str, str]:
    """O processo está de pé? Não olha o banco."""
    return {"status": "ok"}


@router.get("/ready")
def ready(session: Session = Depends(get_session)) -> dict[str, str]:
    """Dá para atender? Confere se o banco responde e se todas as migrações foram aplicadas."""
    try:
        context = MigrationContext.configure(session.connection())
        current = context.get_current_revision()
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Banco de dados indisponível.") from None
    expected = _latest_revision()
    if current != expected:
        raise HTTPException(
            status_code=503,
            detail=(
                f"Banco na migração {current or 'nenhuma'}, mas o app espera a {expected}. "
                "Rode `uv run alembic upgrade head`."
            ),
        )
    return {"status": "ready", "migration": current}


@lru_cache
def _latest_revision() -> str | None:
    return ScriptDirectory(str(BACKEND_DIR / "alembic")).get_current_head()
