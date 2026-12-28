import uuid
from datetime import UTC, datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.core.database import Base
from app.services.text import normalize_text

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
        Index("ix_categories_seed_key", "seed_key", unique=True),
        Index("ix_categories_name_key", "name_key", unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100), unique=True)
    # O nome sem acento e sem caixa, preenchido pelo modelo: impede "Saude" ao lado de "Saúde".
    name_key: Mapped[str | None] = mapped_column(Text, default=None)
    # Nome original da categoria padrão: é por ele que o app a encontra, mesmo renomeada.
    # Vazio = criada pelo usuário. Mesma ideia de `Rule.seed_key`.
    seed_key: Mapped[str | None] = mapped_column(String(100), default=None)
    color: Mapped[str | None] = mapped_column(String(20), default=None)
    kind: Mapped[str] = mapped_column(String(20), default="expense", server_default="expense")
    # Impressão digital (tipo, cor) da última versão gravada pelo seed. Se a categoria deixou de
    # bater com ela, o usuário a editou e o seed não mexe mais. Mesma ideia de `Rule`.
    seed_signature: Mapped[str | None] = mapped_column(String(64), default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    @property
    def is_default(self) -> bool:
        return self.seed_key is not None

    @validates("name")
    def _fill_name_key(self, _key: str, name: str) -> str:
        self.name_key = normalize_text(name)
        return name
