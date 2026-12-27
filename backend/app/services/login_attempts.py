"""Limite de tentativas de senha, por IP e no total.

A tentativa é gravada e confirmada **antes** de contar. Assim, de várias simultâneas, cada uma
enxerga as que vieram antes dela, e nunca passam mais do que o limite. Contar primeiro e gravar
depois deixaria todas passarem juntas.

Só isso faria várias simultâneas se enxergarem entre si e serem todas recusadas, até a senha
certa. Por isso gravar, contar e apagar acontecem sob um lock: passam exatamente `MAX_PER_IP`.
O lock vale dentro de um processo, e o app roda num só (um worker do Uvicorn).
"""

import math
import threading
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import LoginAttempt

WINDOW = timedelta(minutes=15)
MAX_PER_IP = 5
MAX_TOTAL = 20

_lock = threading.Lock()


class TooManyAttempts(Exception):
    def __init__(self, retry_after: int) -> None:
        super().__init__(retry_after)
        self.retry_after = retry_after  # segundos


def _recent(session: Session, now: datetime) -> list[tuple[uuid.UUID, str, datetime]]:
    """Tentativas dentro da janela, da mais antiga para a mais nova."""
    rows = session.execute(
        select(LoginAttempt.id, LoginAttempt.ip, LoginAttempt.attempted_at)
        .where(LoginAttempt.attempted_at > now - WINDOW)
        .order_by(LoginAttempt.attempted_at)
    )
    # O SQLite devolve a data sem fuso; tudo é gravado em UTC.
    return [(id, ip, at if at.tzinfo else at.replace(tzinfo=UTC)) for id, ip, at in rows]


def register(session: Session, ip: str, now: datetime) -> uuid.UUID:
    """Grava a tentativa e devolve o id; no sucesso, quem chamou a apaga com `forget`.

    Acima do limite ela é apagada (senão insistir esticaria o bloqueio) e sobe `TooManyAttempts`.
    """
    with _lock:
        return _register(session, ip, now)


def _register(session: Session, ip: str, now: datetime) -> uuid.UUID:
    session.execute(delete(LoginAttempt).where(LoginAttempt.attempted_at <= now - WINDOW))
    attempt = LoginAttempt(id=uuid.uuid4(), ip=ip, attempted_at=now)
    session.add(attempt)
    session.commit()

    recent = _recent(session, now)
    from_ip = sum(1 for _, other_ip, _at in recent if other_ip == ip)
    if from_ip <= MAX_PER_IP and len(recent) <= MAX_TOTAL:
        session.commit()  # solta a conexão antes do scrypt
        return attempt.id

    forget(session, attempt.id)
    session.commit()
    others = [(other_ip, at) for id, other_ip, at in recent if id != attempt.id]
    waits = [
        # Libera quando sobrarem menos que `limit` tentativas na janela.
        times[-limit] + WINDOW - now
        for times, limit in (
            ([at for other_ip, at in others if other_ip == ip], MAX_PER_IP),
            ([at for _, at in others], MAX_TOTAL),
        )
        if len(times) >= limit
    ]
    raise TooManyAttempts(max(1, math.ceil(max(waits, default=timedelta()).total_seconds())))


def keep(session: Session, attempt_id: uuid.UUID, ip: str, now: datetime) -> None:
    """Senha errada: garante que a falha ficou registrada e faz `commit`.

    Um `reset-password` rodando ao mesmo tempo apaga as tentativas, inclusive as que ainda
    estavam sendo conferidas.
    """
    if session.scalar(select(LoginAttempt.id).where(LoginAttempt.id == attempt_id)) is None:
        session.add(LoginAttempt(id=attempt_id, ip=ip, attempted_at=now))
    session.commit()


def forget(session: Session, attempt_id: uuid.UUID) -> None:
    """Apaga uma tentativa; o `commit` é de quem chamou."""
    session.execute(delete(LoginAttempt).where(LoginAttempt.id == attempt_id))
