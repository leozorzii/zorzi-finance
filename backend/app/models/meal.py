"""Módulo de nutrição (spec 0104). Não depende das finanças nem dos treinos."""

import uuid
from datetime import UTC, date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    Text,
    Time,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, validates

from app.core.database import Base
from app.services.text import normalize_text


def _now() -> datetime:
    return datetime.now(UTC)


def _value_checks(table: str) -> tuple[CheckConstraint, CheckConstraint]:
    return (
        CheckConstraint("kcal BETWEEN 0 AND 10000", name=f"ck_{table}_kcal"),
        CheckConstraint("protein_g BETWEEN 0 AND 500", name=f"ck_{table}_protein"),
    )


class Meal(Base):
    """Uma refeição. O id nasce no aparelho, para o reenvio não duplicar."""

    __tablename__ = "meals"
    __table_args__ = (
        *_value_checks("meals"),
        CheckConstraint("version > 0", name="ck_meals_version"),
        Index("ix_meals_day", "day"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    day: Mapped[date] = mapped_column(Date)
    eaten_at: Mapped[time] = mapped_column(Time)  # horário local, sem fuso
    text: Mapped[str] = mapped_column(Text)
    # Vazio é diferente de zero: "não anotei" e "não tem".
    kcal: Mapped[int | None] = mapped_column(Integer)
    protein_g: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    # Reenvio e conflito entre aparelhos: ver `services/meals.py`.
    version: Mapped[int] = mapped_column(Integer)
    device_id: Mapped[uuid.UUID] = mapped_column(Uuid)  # quem gravou por último
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class MealDeviceSeq(Base):
    """A maior sequência confirmada de cada aparelho numa refeição: o que veio antes não vale."""

    __tablename__ = "meal_device_seqs"

    meal_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("meals.id", ondelete="CASCADE"), primary_key=True
    )
    device_id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    device_seq: Mapped[int] = mapped_column(Integer)


class MealFavorite(Base):
    """Um atalho de registro. A refeição copia os valores: não há ligação entre as duas."""

    __tablename__ = "meal_favorites"
    __table_args__ = _value_checks("meal_favorites")

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    text: Mapped[str] = mapped_column(Text)
    # Texto sem acento e sem caixa, preenchido pelo modelo.
    text_key: Mapped[str] = mapped_column(Text, unique=True)
    kcal: Mapped[int | None] = mapped_column(Integer)
    protein_g: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Sobe a cada mudança de conteúdo: quem edita diz de qual partiu.
    version: Mapped[int] = mapped_column(Integer, default=1)

    @validates("text")
    def _fill_text_key(self, _key: str, text: str) -> str:
        self.text_key = normalize_text(text)
        return text


class DeletedMeal(Base):
    """Marca de refeição excluída: um envio atrasado não a recria."""

    __tablename__ = "deleted_meals"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    deleted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
