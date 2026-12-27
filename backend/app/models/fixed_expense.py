import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class FixedExpense(Base):
    """Uma despesa que se repete todo mês fora da fatura (academia, plano de celular).

    Valor e dia de vencimento ficam em `FixedExpenseVersion`, para mudar sem reescrever o passado.
    As ocorrências de cada mês não são guardadas: são calculadas na leitura. Só o pagamento é.
    """

    __tablename__ = "fixed_expenses"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(80))
    category_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("categories.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    versions: Mapped[list["FixedExpenseVersion"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, order_by="FixedExpenseVersion.starts_on"
    )
    payments: Mapped[list["FixedExpensePayment"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )


class FixedExpenseVersion(Base):
    """O que vale a partir de um mês (até a próxima versão).

    `starts_on` é sempre o dia 1. `amount` vazio marca que o gasto foi encerrado dali em diante.
    """

    __tablename__ = "fixed_expense_versions"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_fixed_expense_versions_amount"),
        CheckConstraint("due_day BETWEEN 1 AND 31", name="ck_fixed_expense_versions_due_day"),
    )

    expense_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("fixed_expenses.id", ondelete="CASCADE"), primary_key=True
    )
    starts_on: Mapped[date] = mapped_column(Date, primary_key=True)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    due_day: Mapped[int]


class FixedExpensePayment(Base):
    """O mês marcado como pago. Não é um lançamento: não entra no gasto realizado.

    Com `transaction_id`, o pagamento foi comprovado por um lançamento importado; se ele for
    apagado (importação desfeita), o banco apaga esta linha e o mês volta a ficar em aberto.
    """

    __tablename__ = "fixed_expense_payments"
    __table_args__ = (CheckConstraint("amount > 0", name="ck_fixed_expense_payments_amount"),)

    expense_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("fixed_expenses.id", ondelete="CASCADE"), primary_key=True
    )
    month: Mapped[date] = mapped_column(Date, primary_key=True)
    paid_on: Mapped[date] = mapped_column(Date)
    # Cópia do valor pago: mudar o valor previsto depois não altera o que já foi pago.
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    # Único: um lançamento não paga duas ocorrências.
    transaction_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("transactions.id", ondelete="CASCADE"), unique=True
    )
