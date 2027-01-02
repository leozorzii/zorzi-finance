"""Favoritos: nome repetido, ordem de uso e a cópia dos valores na refeição."""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.models import MealFavorite
from app.routers import nutrition
from app.schemas.meal import FavoriteWrite
from app.services import meals as service
from app.services.clock import get_today
from tests.meal_api import TODAY, favorite, meal, put


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


def texts(client: TestClient) -> list[str]:
    return [f["text"] for f in client.get("/nutrition/favorites").json()]


def test_create_edit_and_delete(client: TestClient) -> None:
    created = favorite(client, "  Café com leite ", kcal=200, protein_g="8")
    assert (created["text"], created["protein_g"], created["last_used_at"]) == (
        "Café com leite",
        "8.0",
        None,
    )

    url = f"/nutrition/favorites/{created['id']}"
    edited = client.put(url, json={"text": "café com leite e pão", "kcal": 0, "base_version": 1})
    assert edited.status_code == 200
    assert (edited.json()["kcal"], edited.json()["protein_g"]) == (0, None)

    assert client.delete(url).status_code == 204
    assert texts(client) == []


def test_a_repeated_name_ignores_accents_and_case(client: TestClient) -> None:
    favorite(client, "Café")
    other = favorite(client, "Pão")

    assert client.post("/nutrition/favorites", json={"text": "CAFE"}).status_code == 409
    response = client.put(
        f"/nutrition/favorites/{other['id']}", json={"text": "cafe", "base_version": 1}
    )
    assert response.status_code == 409
    # O próprio favorito pode mudar a grafia do nome.
    assert (
        client.put(
            f"/nutrition/favorites/{other['id']}", json={"text": "pao", "base_version": 1}
        ).status_code
        == 200
    )


def test_a_text_that_normalizes_to_nothing_is_refused(client: TestClient) -> None:
    assert client.post("/nutrition/favorites", json={"text": "\u0301"}).status_code == 422


def test_an_unknown_favorite_is_404(client: TestClient) -> None:
    url = f"/nutrition/favorites/{uuid.uuid4()}"

    assert client.put(url, json={"text": "x", "base_version": 1}).status_code == 404
    assert client.delete(url).status_code == 404


def test_registering_a_meal_brings_the_favorite_to_the_front(client: TestClient) -> None:
    favorite(client, "Banana")
    favorite(client, "Aveia")
    favorite(client, "Crepioca")
    assert texts(client) == ["Aveia", "Banana", "Crepioca"]  # nenhum usado: por nome

    put(client, meal(text="crepioca"))
    assert texts(client) == ["Crepioca", "Aveia", "Banana"]

    put(client, meal(text="BANANA"))
    assert texts(client) == ["Banana", "Crepioca", "Aveia"]


def test_only_a_new_meal_counts_as_use(client: TestClient) -> None:
    favorite(client, "Banana")
    meal_id = str(uuid.uuid4())
    put(client, meal(text="outra coisa"), meal_id)

    assert put(client, meal(text="banana", device_seq=2), meal_id).status_code == 200

    assert client.get("/nutrition/favorites").json()[0]["last_used_at"] is None


def test_changing_a_favorite_does_not_change_past_meals(client: TestClient) -> None:
    created = favorite(client, "Marmita", kcal=600)
    put(client, meal(text="Marmita", kcal=600))

    client.put(
        f"/nutrition/favorites/{created['id']}",
        json={"text": "Marmita G", "kcal": 900, "base_version": 1},
    )
    client.delete(f"/nutrition/favorites/{created['id']}")

    today = client.get("/nutrition/start-data").json()["today_meals"]
    assert [(m["text"], m["kcal"]) for m in today] == [("Marmita", 600)]


@pytest.mark.parametrize("new_text", ["Banana com aveia", "Banana"])  # com e sem mudança
def test_saving_a_favorite_deleted_meanwhile_is_not_found(
    concurrent_engine: Engine, new_text: str
) -> None:
    """Outro pedido exclui o favorito depois de este o ter lido e antes de gravar (#152)."""
    factory = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    with factory() as session:
        favorite_id = service.save_favorite(session, FavoriteWrite(text="Banana")).id

    with factory() as editing, factory() as deleting:
        loaded = editing.get(MealFavorite, favorite_id)
        service.delete_favorite(deleting, deleting.get(MealFavorite, favorite_id))

        with pytest.raises(service.FavoriteNotFoundError):
            service.save_favorite(editing, FavoriteWrite(text=new_text), loaded)

    with factory() as session:
        assert service.favorites(session) == []


def test_editing_a_favorite_deleted_meanwhile_answers_404(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    url = f"/nutrition/favorites/{favorite(client, 'Banana')['id']}"
    load = nutrition._get_favorite

    def load_then_lose(session, favorite_id):
        found = load(session, favorite_id)
        # Apaga só no banco: o objeto já lido continua na mão, como num pedido simultâneo.
        table = MealFavorite.__table__
        session.connection().execute(table.delete().where(table.c.id == favorite_id))
        return found

    monkeypatch.setattr(nutrition, "_get_favorite", load_then_lose)

    response = client.put(url, json={"text": "Banana com aveia", "base_version": 1})

    assert (response.status_code, response.json()["detail"]) == (404, "Favorito não encontrado.")


def test_a_stale_favorite_edit_asks_which_one_to_keep(client: TestClient) -> None:
    """Celular e computador abriram o mesmo favorito; o segundo a salvar é avisado (#153)."""
    created = favorite(client, "Marmita", kcal=700)
    url = f"/nutrition/favorites/{created['id']}"
    first = client.put(url, json={"text": "Marmita", "kcal": 800, "base_version": 1})
    assert (first.status_code, first.json()["version"]) == (200, 2)

    stale = client.put(url, json={"text": "Marmita", "kcal": 900, "base_version": 1})

    assert stale.status_code == 409
    assert (stale.json()["current"]["kcal"], stale.json()["current"]["version"]) == (800, 2)
    kept = client.put(url, json={"text": "Marmita", "kcal": 900, "base_version": 2})
    assert (kept.status_code, kept.json()["version"]) == (200, 3)
    # Repetir o que já está guardado não é conflito (a resposta anterior pode ter se perdido).
    again = client.put(url, json={"text": "Marmita", "kcal": 900, "base_version": 2})
    assert (again.status_code, again.json()["version"]) == (200, 3)
