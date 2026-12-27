"""O porteiro da API: sem sessão nada responde, e pedidos de outros sites são recusados."""

import asyncio
import re
import uuid

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, settings
from app.main import app, create_app
from tests.conftest import BASE_URL

PUBLIC = {("post", "/auth/login"), ("get", "/health"), ("get", "/ready")}
OPERATIONS = [
    (method, path)
    for path, methods in app.openapi()["paths"].items()
    for method in methods
    if (method, path) not in PUBLIC
]


def test_the_contract_lists_enough_private_routes() -> None:
    """Sem um mínimo, o teste abaixo passaria com uma lista vazia."""
    assert len(OPERATIONS) >= 50


@pytest.mark.parametrize(("method", "path"), OPERATIONS)
def test_every_route_needs_a_session(anonymous_client: TestClient, method: str, path: str) -> None:
    response = anonymous_client.request(method, re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path))

    assert response.status_code == 401
    assert response.headers["cache-control"] == "no-store"


def test_an_unknown_route_also_needs_a_session(anonymous_client: TestClient) -> None:
    assert anonymous_client.get("/nada").status_code == 401
    assert anonymous_client.get("/health/").status_code == 401


def test_a_bad_cookie_is_refused(anonymous_client: TestClient) -> None:
    anonymous_client.cookies.set(settings.session_cookie_name, "inventado")

    assert anonymous_client.get("/accounts").status_code == 401


def test_a_session_opens_the_routes(client: TestClient) -> None:
    response = client.get("/accounts")

    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"


def test_a_malformed_upload_without_a_cookie_is_401_not_422(anonymous_client: TestClient) -> None:
    response = anonymous_client.post(
        "/imports/preview",
        content=b"isto nao e multipart",
        headers={"Content-Type": "multipart/form-data; boundary=x"},
    )

    assert response.status_code == 401


def test_the_body_of_an_anonymous_request_is_never_read() -> None:
    async def receive():
        raise AssertionError("o corpo foi lido")

    sent = []

    async def send(message) -> None:
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "scheme": "https",
        "method": "POST",
        "path": "/imports",
        "raw_path": b"/imports",
        "root_path": "",
        "query_string": b"",
        "headers": [(b"host", b"localhost"), (b"content-length", b"1000000")],
        "client": ("127.0.0.1", 1),
        "server": ("localhost", 443),
    }
    asyncio.run(app(scope, receive, send))

    assert sent[0]["status"] == 401


# Origem


@pytest.mark.parametrize(
    "headers",
    [
        {"Origin": "https://outro.example"},
        {"Origin": "null"},
        {"Sec-Fetch-Site": "cross-site"},
        {"Origin": "http://localhost:5173", "Sec-Fetch-Site": "cross-site"},
    ],
)
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE"])
def test_writes_from_another_site_are_refused(
    client: TestClient, method: str, headers: dict[str, str]
) -> None:
    response = client.request(method, "/accounts", headers=headers)

    assert response.status_code == 403
    assert response.json()["detail"] == "Pedido recusado: veio de outro site."
    assert response.headers["cache-control"] == "no-store"


def test_login_from_another_site_is_refused(anonymous_client: TestClient) -> None:
    response = anonymous_client.post(
        "/auth/login",
        json={"username": "dona", "password": "uma frase secreta bem comprida"},
        headers={"Origin": "https://outro.example"},
    )

    assert response.status_code == 403


def test_the_front_origin_may_write_and_reads_ignore_the_origin(client: TestClient) -> None:
    allowed = client.post(
        "/accounts",
        json={"name": "Conta", "type": "checking", "institution": "nubank"},
        headers={"Origin": "http://localhost:5173", "Sec-Fetch-Site": "same-origin"},
    )

    assert allowed.status_code == 201
    assert client.get("/accounts", headers={"Origin": "https://outro.example"}).status_code == 200


def test_behind_a_root_path_nothing_becomes_public() -> None:
    """Sem suporte a `--root-path`: o caminho prefixado não casa e fica fechado."""
    prefixed = TestClient(app, base_url=BASE_URL, root_path="/api")

    assert prefixed.get("/api/health").status_code == 401


def test_an_unhandled_error_is_not_cached_either(client: TestClient) -> None:
    broken = create_app()
    broken.state.session_factory = app.state.session_factory

    def boom() -> None:
        raise RuntimeError("descrição que não pode sair")

    broken.add_api_route("/boom", boom)
    reader = TestClient(broken, base_url=BASE_URL, raise_server_exceptions=False)
    name = settings.session_cookie_name
    reader.cookies.set(name, client.cookies[name])

    response = reader.get("/boom")

    assert response.status_code == 500
    assert response.headers["cache-control"] == "no-store"
    assert "descrição" not in response.text


# Host, CORS e documentação


def test_an_unknown_host_is_refused(client: TestClient) -> None:
    response = client.get("/health", headers={"Host": "outro.example"})

    assert response.status_code == 400
    assert response.headers["cache-control"] == "no-store"


def test_cors_is_off_by_default(anonymous_client: TestClient) -> None:
    response = anonymous_client.get("/health", headers={"Origin": "http://localhost:5173"})

    assert "access-control-allow-origin" not in response.headers


def test_configured_cors_answers_the_preflight_without_a_session() -> None:
    other = create_app(Settings(cors_origins=["https://front.example"]))

    response = TestClient(other, base_url=BASE_URL).options(
        "/accounts",
        headers={"Origin": "https://front.example", "Access-Control-Request-Method": "GET"},
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "https://front.example"


@pytest.mark.parametrize("field", ["cors_origins", "app_origins", "allowed_hosts"])
def test_wildcards_are_refused(field: str) -> None:
    with pytest.raises(ValidationError):
        Settings(**{field: ["*"]})


@pytest.mark.parametrize("path", ["/docs", "/redoc", "/openapi.json"])
def test_the_documentation_only_exists_in_debug(client: TestClient, session: Session, path) -> None:
    assert client.get(path).status_code == 404

    debug = create_app(Settings(debug=True))
    debug.state.session_factory = app.state.session_factory  # a do banco de teste
    reader = TestClient(debug, base_url=BASE_URL)
    name = settings.session_cookie_name
    reader.cookies.set(name, client.cookies[name])
    assert reader.get(path).status_code == 200
    assert TestClient(debug, base_url=BASE_URL).get(path).status_code == 401
