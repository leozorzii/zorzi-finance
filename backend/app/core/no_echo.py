from collections.abc import Callable

from fastapi import HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute


class NoEchoRoute(APIRoute):
    """O 422 padrão do FastAPI devolve o que foi enviado, como a senha ou os valores do plano."""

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
