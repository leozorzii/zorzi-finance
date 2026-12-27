"""Teto para o corpo do pedido, aplicado antes de o FastAPI ler o formulário.

Conferir o tamanho dentro da rota é tarde: a essa altura o multipart inteiro já foi recebido e
gravado em arquivos temporários.
"""

from collections.abc import Callable

from fastapi import HTTPException, Request, Response
from fastapi.routing import APIRoute
from starlette.types import Message


def limited_body_route(base: type[APIRoute], max_bytes: int, message: str) -> type[APIRoute]:
    """Uma `route_class` que responde 413 a corpos maiores que `max_bytes`."""

    class LimitedBodyRoute(base):
        def get_route_handler(self) -> Callable:
            handler = super().get_route_handler()

            async def limited(request: Request) -> Response:
                declared = request.headers.get("content-length", "")
                if declared.isdigit() and int(declared) > max_bytes:
                    raise HTTPException(status_code=413, detail=message)
                received = 0

                # O tamanho declarado pode faltar (envio em pedaços): conta o que chega.
                async def receive() -> Message:
                    nonlocal received
                    chunk = await request.receive()
                    received += len(chunk.get("body", b""))
                    if received > max_bytes:
                        raise HTTPException(status_code=413, detail=message)
                    return chunk

                return await handler(Request(request.scope, receive))

            return limited

    return LimitedBodyRoute
