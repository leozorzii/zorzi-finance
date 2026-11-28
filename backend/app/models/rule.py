import uuid
from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Rule(Base):
    """Regra de categorização: condições e ações em JSON, avaliadas por prioridade.

    Exemplo:
        conditions = [{"field": "description", "op": "contains", "value": "UBER"}]
        actions = {"set_category": "<id da categoria>"}
    """

    __tablename__ = "rules"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    priority: Mapped[int] = mapped_column(Integer, default=100)  # menor valor avalia primeiro
    conditions: Mapped[list | dict] = mapped_column(JSON)
    actions: Mapped[dict] = mapped_column(JSON)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
