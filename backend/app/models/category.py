import uuid
from datetime import UTC, datetime

from sqlalchemy import CheckConstraint, DateTime, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

CATEGORY_KINDS = ("expense", "income", "transfer", "investment", "pending")
# Lançamentos nestas categorias ficam fora de dashboard e metas (não são gasto nem renda reais).
EXCLUDED_KINDS = frozenset({"transfer", "investment", "pending"})


class Category(Base):
    """Categoria de gasto/receita (ex.: Assinaturas).

    `kind` diz o que a categoria significa: gasto, renda, transferência entre contas próprias,
    movimento de investimento ou "a confirmar". Transferência, investimento e "a confirmar"
    saem automaticamente dos relatórios (`EXCLUDED_KINDS`).
    """

    __tablename__ = "categories"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('expense', 'income', 'transfer', 'investment', 'pending')",
            name="ck_categories_kind",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    color: Mapped[str | None] = mapped_column(String(20), default=None)
    kind: Mapped[str] = mapped_column(String(20), default="expense", server_default="expense")
    # Impressão digital (tipo, cor) da última versão gravada pelo seed. Se a categoria deixou de
    # bater com ela, o usuário a editou e o seed não mexe mais. Mesma ideia de `Rule`.
    seed_signature: Mapped[str | None] = mapped_column(String(64), default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
