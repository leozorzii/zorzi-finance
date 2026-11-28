import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, ForeignKey, Integer, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.transaction import Transaction


class ImportLog(Base):
    """Registro de uma importação de arquivo; permite listar e desfazer o lote inteiro."""

    __tablename__ = "import_logs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id"))
    filename: Mapped[str] = mapped_column(String(255))
    format: Mapped[str] = mapped_column(String(30))  # ex.: nubank_card
    transaction_count: Mapped[int] = mapped_column(Integer, default=0)
    total_credit: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    total_debit: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    transactions: Mapped[list["Transaction"]] = relationship(back_populates="import_log")
