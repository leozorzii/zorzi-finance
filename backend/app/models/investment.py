import uuid
from datetime import UTC, datetime
from datetime import date as Date_
from decimal import Decimal

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Investment(Base):
    """Uma caixinha: um nome e o percentual do CDI que ela rende."""

    __tablename__ = "investments"
    __table_args__ = (CheckConstraint("cdi_percent > 0", name="ck_investments_cdi_percent"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(80))
    cdi_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    movements: Mapped[list["InvestmentMovement"]] = relationship(
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="InvestmentMovement.date, InvestmentMovement.created_at",
    )


class InvestmentMovement(Base):
    """Um aporte ou um resgate. O consumo FIFO não é guardado: é recalculado na leitura.

    Com `transaction_id`, o movimento veio de um lançamento importado; se ele for apagado
    (importação desfeita), o banco apaga o movimento junto.
    """

    __tablename__ = "investment_movements"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('contribution', 'redemption')", name="ck_investment_movements_kind"
        ),
        CheckConstraint("amount > 0", name="ck_investment_movements_amount"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    investment_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("investments.id", ondelete="CASCADE"), index=True
    )
    kind: Mapped[str] = mapped_column(String(12))
    date: Mapped[Date_] = mapped_column(Date)
    # Aporte: o que foi aplicado. Resgate: o que caiu na conta (líquido).
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    closes_all: Mapped[bool] = mapped_column(default=False)
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), unique=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )


class CdiRate(Base):
    """Cache das séries do SGS: 12 (CDI % ao dia) e 4389 (CDI % ao ano, base 252)."""

    __tablename__ = "cdi_rates"

    series: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    date: Mapped[Date_] = mapped_column(Date, primary_key=True)
    value: Mapped[Decimal] = mapped_column(Numeric(12, 8))


class CdiCoverage(Base):
    """Desde quando cada série já foi pedida. O fim da cobertura é a última taxa guardada.

    Sem isso, um fim de semana no começo do período pareceria sempre "faltando".
    """

    __tablename__ = "cdi_coverage"

    series: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    covered_from: Mapped[Date_] = mapped_column(Date)
