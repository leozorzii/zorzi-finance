import uuid
from datetime import UTC, datetime

from sqlalchemy import CheckConstraint, DateTime, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Account(Base):
    """Conta corrente ou cartão de crédito."""

    __tablename__ = "accounts"
    __table_args__ = (
        CheckConstraint("type IN ('checking', 'credit_card')", name="ck_accounts_type"),
        CheckConstraint(
            "institution IN ('nubank', 'inter', 'other')", name="ck_accounts_institution"
        ),
        # Cartão precisa dos dias de fechamento e vencimento para calcular a fatura.
        CheckConstraint(
            "type != 'credit_card' OR ("
            "closing_day IS NOT NULL AND closing_day BETWEEN 1 AND 31 "
            "AND due_day IS NOT NULL AND due_day BETWEEN 1 AND 31)",
            name="ck_accounts_card_days",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(20))
    institution: Mapped[str] = mapped_column(String(20))
    closing_day: Mapped[int | None] = mapped_column(default=None)
    due_day: Mapped[int | None] = mapped_column(default=None)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )
