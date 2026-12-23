import uuid
from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class RuleRun(Base):
    """Uma vez em que as regras foram reaplicadas ao histórico. Guarda o necessário p/ desfazer."""

    __tablename__ = "rule_runs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    changes: Mapped[list["RuleRunChange"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )


class RuleRunChange(Base):
    """Como estava um lançamento antes de a regra mudar a categoria dele."""

    __tablename__ = "rule_run_changes"
    # A chave primária começa por run_id, então não ajuda a achar as mudanças de um lançamento;
    # o banco precisa disso para apagá-las em cascata quando uma importação é desfeita.
    __table_args__ = (Index("ix_rule_run_changes_transaction_id", "transaction_id"),)

    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("rule_runs.id", ondelete="CASCADE"), primary_key=True
    )
    transaction_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), primary_key=True
    )
    old_category_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("categories.id"))
    new_category_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("categories.id"))
    old_exclude_from_reports: Mapped[bool] = mapped_column(Boolean)
    old_chosen_by_user: Mapped[bool | None] = mapped_column(Boolean)
