"""Login: o usuário, as sessões abertas e as tentativas recentes de senha."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    UniqueConstraint,
    Uuid,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class User(Base):
    """O dono do app. A senha nunca é guardada, só o hash scrypt dela."""

    __tablename__ = "users"
    # Uma linha só: `singleton` vale sempre 1 e não se repete, então o próprio banco recusa o
    # segundo usuário, mesmo com dois `create-user` ao mesmo tempo.
    __table_args__ = (
        CheckConstraint("singleton = 1", name="ck_users_singleton"),
        UniqueConstraint("singleton", name="uq_users_singleton"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    singleton: Mapped[int] = mapped_column(default=1)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )


class LoginSession(Base):
    """Uma sessão aberta. Do token do cookie, o banco guarda só o SHA-256."""

    __tablename__ = "sessions"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_used_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Aparelho de confiança: dura 30 dias, sem limite de inatividade.
    trusted: Mapped[bool] = mapped_column(default=False, server_default=false())


class LoginAttempt(Base):
    """Uma senha errada (ou ainda sendo conferida), usada para limitar tentativas."""

    __tablename__ = "login_attempts"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    ip: Mapped[str] = mapped_column(String(64), index=True)
    attempted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
