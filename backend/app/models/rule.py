import uuid
from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Integer, String, UniqueConstraint, Uuid, false
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Rule(Base):
    """Regra de categorização: condições e ações em JSON, avaliadas por prioridade.

    Exemplo:
        conditions = [{"field": "description", "op": "contains", "value": "UBER"}]
        actions = {"set_category": "<id da categoria>"}
    """

    __tablename__ = "rules"
    __table_args__ = (UniqueConstraint("seed_key", name="uq_rules_seed_key"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    priority: Mapped[int] = mapped_column(Integer, default=100)  # menor valor avalia primeiro
    conditions: Mapped[list | dict] = mapped_column(JSON)
    actions: Mapped[dict] = mapped_column(JSON)
    # Impressão digital (prioridade, condições, ações) da última versão gravada pelo seed.
    # Se a regra deixou de bater com ela, o usuário a editou e o seed não a sobrescreve mais.
    # Regras criadas pelo usuário ficam com None.
    seed_signature: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # Nome original da regra padrão: identifica a regra mesmo que o usuário a renomeie.
    # None = regra criada pelo usuário (o seed nunca encosta nela).
    seed_key: Mapped[str | None] = mapped_column(String(100), default=None)
    # O usuário reordenou as regras: o seed continua atualizando o conteúdo, mas não a ordem.
    priority_edited: Mapped[bool] = mapped_column(Boolean, default=False, server_default=false())
    # Regra padrão excluída pelo usuário. A linha fica como marca, senão o seed a recriaria.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), default=None)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
