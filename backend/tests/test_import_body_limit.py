"""O corpo grande demais é recusado antes de o formulário ser lido."""

import pytest

from app.routers.imports import MAX_FILE_BYTES
from tests.asgi import post_in_chunks

PATHS = ["/imports", "/imports/preview"]


@pytest.mark.parametrize("path", PATHS)
def test_a_body_declared_too_big_is_refused_without_reading_it(client, path):
    headers = [(b"content-length", str(500 * 1024 * 1024).encode())]

    assert post_in_chunks(client, path, 500, headers) == (413, 0)


@pytest.mark.parametrize("path", PATHS)
def test_a_body_without_declared_size_is_cut_when_it_passes_the_limit(client, path):
    status, read = post_in_chunks(client, path, 500)

    assert status == 413
    assert read <= 8


@pytest.mark.parametrize("path", PATHS)
def test_a_file_of_exactly_the_limit_is_not_refused_by_its_size(client, path):
    response = client.post(
        path,
        data={"account_id": "00000000-0000-0000-0000-000000000000"},
        files={"file": ("x.csv", b"x" * MAX_FILE_BYTES, "text/csv")},
    )

    assert response.status_code == 404  # passou do teto e chegou a procurar a conta
