import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Numeric, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Goal(Base):
    """Uma meta: limite de uma categoria, limite do total do mês ou meta de aporte.

    O valor não fica aqui, e sim em `GoalVersion`: assim mudar a meta agora não muda o resultado
    dos meses que já passaram.
    """

    __tablename__ = "goals"
    __table_args__ = (
        CheckConstraint("kind IN ('category', 'total', 'saving')", name="ck_goals_kind"),
        CheckConstraint("period IN ('week', 'month')", name="ck_goals_period"),
        CheckConstraint(
            "(kind = 'category') = (category_id IS NOT NULL)", name="ck_goals_category"
        ),
        CheckConstraint("kind = 'category' OR period = 'month'", name="ck_goals_monthly"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    # "tipo:período:categoria". Único, para não existirem duas metas da mesma coisa. Um UNIQUE nas
    # três colunas não serviria: para o banco, dois NULL de categoria são diferentes.
    scope: Mapped[str] = mapped_column(String(60), unique=True)
    kind: Mapped[str] = mapped_column(String(10))
    period: Mapped[str] = mapped_column(String(5))
    category_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("categories.id"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    versions: Mapped[list["GoalVersion"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, order_by="GoalVersion.starts_on"
    )


class GoalVersion(Base):
    """O valor que vale a partir de um período (até a próxima versão).

    `starts_on` é sempre o começo de um período (dia 1 ou uma segunda-feira). `amount` vazio marca
    que a meta foi encerrada dali em diante.
    """

    __tablename__ = "goal_versions"
    __table_args__ = (CheckConstraint("amount > 0", name="ck_goal_versions_amount"),)

    goal_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("goals.id", ondelete="CASCADE"), primary_key=True
    )
    starts_on: Mapped[date] = mapped_column(Date, primary_key=True)
    amount: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
