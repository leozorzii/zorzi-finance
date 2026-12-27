"""Endpoints de login. São `def` (e não `async def`) para o scrypt não travar o servidor."""

import ipaddress
import uuid
from collections.abc import Callable
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_session
from app.core.gate import NO_SESSION, PASSIVE_ROUTES
from app.models import User
from app.schemas.auth import LoginInput, PasswordChangeInput, UserRead
from app.services import login_attempts, login_sessions, passwords

BAD_CREDENTIALS = "Usuário ou senha incorretos."


class _NoEchoRoute(APIRoute):
    """O 422 padrão do FastAPI devolve o que foi enviado, e aqui isso inclui a senha."""

    def get_route_handler(self) -> Callable:
        handler = super().get_route_handler()

        async def safe_handler(request: Request) -> Response:
            try:
                return await handler(request)
            except RequestValidationError:
                raise HTTPException(
                    status_code=422, detail="Dados inválidos. Confira os campos enviados."
                ) from None

        return safe_handler


router = APIRouter(prefix="/auth", tags=["auth"], route_class=_NoEchoRoute)


def get_now() -> datetime:
    """Dependência do FastAPI: os testes a trocam para avançar o relógio."""
    return datetime.now(UTC)


def client_ip(request: Request) -> str:
    """O `X-Real-IP` só vale atrás do nginx, que o sobrescreve; fora dele, qualquer um o forja."""
    if settings.trust_proxy:
        try:
            return str(ipaddress.ip_address(request.headers.get("x-real-ip", "")))
        except ValueError:
            pass
    return request.client.host if request.client else "unknown"


def current_user(
    request: Request, now: datetime = Depends(get_now), session: Session = Depends(get_session)
) -> User:
    token = request.cookies.get(settings.session_cookie_name)
    touch = (request.method, request.scope["path"]) not in PASSIVE_ROUTES
    user = login_sessions.resolve(session, token, now, touch=touch) if token else None
    if user is None:
        raise HTTPException(status_code=401, detail=NO_SESSION)
    return user


def _cookie_attributes() -> dict:
    return {
        "key": settings.session_cookie_name,
        "path": "/",
        "secure": settings.session_cookie_secure,
        "httponly": True,
        "samesite": "strict",
    }


def _set_cookie(response: Response, token: str) -> None:
    max_age = int(login_sessions.MAX_AGE.total_seconds())
    response.set_cookie(value=token, max_age=max_age, **_cookie_attributes())


def _register_attempt(session: Session, request: Request, now: datetime) -> uuid.UUID:
    try:
        return login_attempts.register(session, client_ip(request), now)
    except login_attempts.TooManyAttempts as error:
        raise HTTPException(
            status_code=429,
            detail="Muitas tentativas. Aguarde alguns minutos e tente de novo.",
            headers={"Retry-After": str(error.retry_after)},
        ) from None


@router.post("/login", response_model=UserRead)
def login(
    data: LoginInput,
    request: Request,
    response: Response,
    now: datetime = Depends(get_now),
    session: Session = Depends(get_session),
) -> UserRead:
    attempt_id = _register_attempt(session, request, now)
    row = session.execute(
        select(User.id, User.name, User.password_hash).where(User.name == data.username.strip())
    ).first()
    session.commit()  # não segura conexão do banco enquanto calcula o scrypt
    matches = passwords.verify_password(data.password, row.password_hash if row else None)
    if not matches or not login_sessions.set_password_if_unchanged(
        session, row.id, row.password_hash, row.password_hash
    ):
        session.rollback()
        login_attempts.keep(session, attempt_id, client_ip(request), now)
        raise HTTPException(status_code=401, detail=BAD_CREDENTIALS)
    token = login_sessions.open_session(session, row.id, now)
    login_attempts.forget(session, attempt_id)
    session.commit()
    _set_cookie(response, token)
    return UserRead(username=row.name)


@router.post("/logout", status_code=204)
def logout(
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> None:
    if not login_sessions.close(session, request.cookies[settings.session_cookie_name]):
        # Uma troca de senha a substituiu no meio do caminho: quem pediu para sair, sai.
        login_sessions.close_all(session, user.id)
    session.commit()
    response.delete_cookie(**_cookie_attributes())


@router.post("/logout-all", status_code=204)
def logout_all(
    response: Response,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> None:
    login_sessions.close_all(session, user.id)
    session.commit()
    response.delete_cookie(**_cookie_attributes())


@router.get("/me", response_model=UserRead)
def me(user: User = Depends(current_user)) -> UserRead:
    return UserRead(username=user.name)


@router.post("/password", response_model=UserRead)
def change_password(
    data: PasswordChangeInput,
    request: Request,
    response: Response,
    user: User = Depends(current_user),
    now: datetime = Depends(get_now),
    session: Session = Depends(get_session),
) -> UserRead:
    """Senha atual errada é 403, e não 401: a sessão continua valendo."""
    try:
        passwords.check_new_password(data.new_password)
    except passwords.InvalidPassword as error:
        raise HTTPException(status_code=422, detail=str(error)) from None
    user_id, username, old_hash = user.id, user.name, user.password_hash
    attempt_id = _register_attempt(session, request, now)

    def wrong() -> HTTPException:
        login_attempts.keep(session, attempt_id, client_ip(request), now)
        return HTTPException(status_code=403, detail="Senha atual incorreta.")

    if not passwords.verify_password(data.current_password, old_hash):
        raise wrong()
    new_hash = passwords.hash_password(data.new_password)
    if not login_sessions.set_password_if_unchanged(session, user_id, old_hash, new_hash):
        session.rollback()
        raise wrong()
    # Conferido depois do scrypt: se a sessão foi encerrada nesse meio-tempo, nada muda.
    if not login_sessions.close(session, request.cookies[settings.session_cookie_name]):
        session.rollback()
        login_attempts.forget(session, attempt_id)
        session.commit()
        raise HTTPException(status_code=401, detail=NO_SESSION)
    login_sessions.close_all(session, user_id)
    token = login_sessions.open_session(session, user_id, now)
    login_attempts.forget(session, attempt_id)
    session.commit()
    _set_cookie(response, token)
    return UserRead(username=username)
