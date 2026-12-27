import uuid
from datetime import UTC, datetime

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String, Uuid
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class PlanImport(Base):
    """Um plano anual importado como metas; permite listar e desfazer."""

    __tablename__ = "plan_imports"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    filename: Mapped[str] = mapped_column(String(255))
    year: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    goals: Mapped[list["PlanImportGoal"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )


class PlanImportGoal(Base):
    """Uma meta criada pela importação e a cópia do que foi gravado nela.

    Se as versões de hoje forem diferentes de `versions`, a pessoa editou a meta depois, e desfazer
    a importação não pode apagá-la.
    """

    __tablename__ = "plan_import_goals"

    plan_import_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("plan_imports.id", ondelete="CASCADE"), primary_key=True
    )
    goal_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("goals.id", ondelete="CASCADE"), primary_key=True
    )
    # [["2027-01-01", "1140.00"], ["2028-01-01", null]]
    versions: Mapped[list[list[str | None]]] = mapped_column(JSON)
