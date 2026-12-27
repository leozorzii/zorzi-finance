"""O porteiro da API: toda rota é negada por padrão, antes de o corpo do pedido ser lido.

É um middleware ASGI puro, e não uma dependência do FastAPI: dependências só rodam depois de o
corpo ser processado, e um upload anônimo não deve nem chegar ao disco. Rota nova já nasce
protegida.

A consulta ao banco usa `app.state.session_factory` e `app.state.clock`, que os testes trocam.
"""

from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import Settings
from app.services import login_sessions

PUBLIC_ROUTES = {("POST", "/auth/login"), ("GET", "/health"), ("GET", "/ready")}
# Consultar a sessão não a renova: a tela pergunta sozinha, de tempos em tempos.
PASSIVE_ROUTES = {("GET", "/auth/me")}
WRITE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

NO_SESSION = "Sessão ausente ou expirada. Entre de novo."
OTHER_SITE = "Pedido recusado: veio de outro site."


class AccessGate:
    def __init__(self, app: ASGIApp, config: Settings) -> None:
        self.app = app
        self.config = config

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "lifespan":
            await self.app(scope, receive, send)
            return
        if scope["type"] != "http":  # não há WebSocket no app
            await send({"type": "websocket.close", "code": 1008})
            return

        request = Request(scope)
        refusal = None
        # A origem vem primeiro, para valer também no login.
        if scope["method"] in WRITE_METHODS and self._from_elsewhere(request):
            refusal = JSONResponse({"detail": OTHER_SITE}, status_code=403)
        # Os caminhos são comparados inteiros. Não há suporte a `--root-path`: com um prefixo nada
        # casa com as rotas públicas, ou seja, a falha é fechada.
        elif (route := (scope["method"], scope["path"])) not in PUBLIC_ROUTES:
            token = request.cookies.get(self.config.session_cookie_name)
            touch = route not in PASSIVE_ROUTES
            if not token or not await run_in_threadpool(
                self._has_session, scope["app"], token, touch
            ):
                refusal = JSONResponse({"detail": NO_SESSION}, status_code=401)
        await (refusal or self.app)(scope, receive, send)

    def _from_elsewhere(self, request: Request) -> bool:
        """Só navegadores mandam esses cabeçalhos; quem não manda ainda precisa do cookie."""
        origin = request.headers.get("origin")
        if origin is not None and origin not in self.config.app_origins:
            return True
        return request.headers.get("sec-fetch-site") == "cross-site"

    @staticmethod
    def _has_session(app, token: str, touch: bool) -> bool:
        with app.state.session_factory() as session:
            now = app.state.clock()
            return login_sessions.resolve(session, token, now, touch=touch) is not None
