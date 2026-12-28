"""Envio em pedaços direto no app, para testar o teto do corpo do pedido."""

import asyncio

from app.core.config import settings
from app.main import app


def post_in_chunks(client, path: str, chunks: int, headers=()) -> tuple[int, int]:
    """Chama o app como ASGI (o TestClient junta o corpo antes). Devolve status e pedaços lidos."""
    read, sent = 0, []
    head = b'--x\r\nContent-Disposition: form-data; name="file"; filename="p.xlsx"\r\n\r\n'

    async def receive():
        nonlocal read
        read += 1
        body = head if read == 1 else b"0" * 1024 * 1024
        return {"type": "http.request", "body": body, "more_body": read <= chunks}

    async def send_message(message) -> None:
        sent.append(message)

    token = client.cookies.get(settings.session_cookie_name)
    cookie = f"{settings.session_cookie_name}={token}".encode()
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "scheme": "https",
        "method": "POST",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": [
            (b"host", b"localhost"),
            (b"content-type", b"multipart/form-data; boundary=x"),
            (b"cookie", cookie),
            *headers,
        ],
        "client": ("127.0.0.1", 1),
        "server": ("localhost", 443),
    }
    asyncio.run(app(scope, receive, send_message))
    return sent[0]["status"], read
