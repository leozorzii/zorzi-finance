"""Sessões de login guardadas no banco.

O token só existe no cookie do navegador; o banco guarda o SHA-256 dele, então quem ler o banco
não consegue usar a sessão de ninguém.
"""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import and_, delete, or_, select, update
from sqlalchemy.orm import Session

from app.models import LoginSession, User

IDLE_LIMIT = timedelta(hours=12)
MAX_AGE = timedelta(days=7)
TRUSTED_AGE = timedelta(days=30)  # aparelho de confiança: só este prazo, contado do login
TOUCH_EVERY = timedelta(minutes=5)  # evita uma escrita no banco a cada requisição


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8", "surrogatepass")).hexdigest()


def _as_utc(value: datetime) -> datetime:
    """O SQLite devolve a data sem fuso; tudo é gravado em UTC."""
    return value if value.tzinfo else value.replace(tzinfo=UTC)


def set_password_if_unchanged(
    session: Session, user_id: uuid.UUID, old_hash: str, new_hash: str
) -> bool:
    """Troca o hash só se ele ainda for `old_hash`, e trava a linha até o `commit`.

    Sem isso, um login conferindo a senha antiga durante uma troca abriria uma sessão depois de
    todas terem sido derrubadas.
    """
    result = session.execute(
        update(User)
        .where(User.id == user_id, User.password_hash == old_hash)
        .values(password_hash=new_hash)
    )
    return result.rowcount == 1


def lifetime(trusted: bool) -> timedelta:
    """Quanto a sessão dura, no máximo, desde o login."""
    return TRUSTED_AGE if trusted else MAX_AGE


def is_trusted(session: Session, token: str) -> bool:
    query = select(LoginSession.trusted).where(LoginSession.token_hash == _hash(token))
    return bool(session.scalar(query))


def open_session(
    session: Session, user_id: uuid.UUID, now: datetime, *, trusted: bool = False
) -> str:
    """Cria uma sessão e devolve o token; o `commit` é de quem chamou."""
    session.execute(
        delete(LoginSession).where(
            or_(
                and_(
                    LoginSession.trusted.is_(False),
                    or_(
                        LoginSession.last_used_at <= now - IDLE_LIMIT,
                        LoginSession.created_at <= now - MAX_AGE,
                    ),
                ),
                LoginSession.created_at <= now - TRUSTED_AGE,
            )
        )
    )
    token = secrets.token_urlsafe(32)
    session.add(
        LoginSession(
            user_id=user_id,
            token_hash=_hash(token),
            created_at=now,
            last_used_at=now,
            trusted=trusted,
        )
    )
    return token


def resolve(session: Session, token: str, now: datetime, *, touch: bool = True) -> User | None:
    """O dono da sessão, se o token ainda vale. Faz `commit`.

    Com `touch=False` a consulta não conta como uso, e a sessão continua podendo expirar.
    """
    row = session.execute(
        select(
            LoginSession.id,
            LoginSession.created_at,
            LoginSession.last_used_at,
            LoginSession.trusted,
            User,
        )
        .join(User, User.id == LoginSession.user_id)
        .where(LoginSession.token_hash == _hash(token))
    ).first()
    if row is None:
        session.commit()
        return None
    session_id, created_at, last_used_at, trusted, user = row
    idle = now - _as_utc(last_used_at)
    unused = not trusted and idle >= IDLE_LIMIT
    if unused or now - _as_utc(created_at) >= lifetime(trusted):
        session.execute(delete(LoginSession).where(LoginSession.id == session_id))
        user = None
    elif touch and idle >= TOUCH_EVERY:
        # A condição é reconferida no banco: outra requisição pode ter gravado um horário mais
        # novo depois da leitura acima, e ele não pode andar para trás.
        session.execute(
            update(LoginSession)
            .where(LoginSession.id == session_id, LoginSession.last_used_at <= now - TOUCH_EVERY)
            .values(last_used_at=now)
            .execution_options(synchronize_session=False)
        )
    session.commit()
    return user


def close(session: Session, token: str) -> bool:
    """Encerra a sessão. `False` quer dizer que ela já não existia."""
    result = session.execute(delete(LoginSession).where(LoginSession.token_hash == _hash(token)))
    return result.rowcount == 1


def close_all(session: Session, user_id: uuid.UUID) -> None:
    session.execute(delete(LoginSession).where(LoginSession.user_id == user_id))
