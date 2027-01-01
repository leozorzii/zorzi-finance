"""Reenviar sem duplicar: a tabela da spec 0104, exclusão e envios simultâneos."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.main import app
from app.models import DeletedMeal, Meal
from app.schemas.meal import MealWrite
from app.services import meals as service
from app.services.clock import get_today
from tests.meal_api import TODAY, meal, put


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


def count(session: Session, model) -> int:
    return session.scalar(select(func.count()).select_from(model))


def test_a_new_id_is_created(client: TestClient) -> None:
    meal_id = str(uuid.uuid4())

    response = put(client, meal(kcal=600, protein_g="35"), meal_id)

    assert response.status_code == 201
    assert response.json() == {
        "id": meal_id,
        "day": TODAY,
        "eaten_at": "12:40",
        "text": "arroz e feijão",
        "kcal": 600,
        "protein_g": "35.0",
        "revision": 1,
        "created_at": response.json()["created_at"],
    }


def test_a_higher_revision_replaces(client: TestClient) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)

    response = put(client, meal(revision=2, kcal=700), meal_id)

    assert (response.status_code, response.json()["kcal"]) == (200, 700)
    assert response.json()["revision"] == 2


@pytest.mark.parametrize("revision", [1, 2])
def test_repeating_the_same_content_changes_nothing(
    client: TestClient, session: Session, revision: int
) -> None:
    """`"55"` e `"55.0"` são o mesmo valor, e o texto é comparado já aparado."""
    meal_id = str(uuid.uuid4())
    put(client, meal(revision=2, protein_g="55"), meal_id)

    again = meal(revision=revision, protein_g="55.0", text="  arroz e feijão ")
    response = put(client, again, meal_id)

    assert (response.status_code, response.json()["revision"]) == (200, 2)
    assert count(session, Meal) == 1


@pytest.mark.parametrize("revision", [1, 2])
@pytest.mark.parametrize(
    "change",
    [
        {"text": "outro prato"},
        {"eaten_at": "13:00"},
        {"day": "2027-01-05"},
        {"kcal": 0},
        {"protein_g": "0"},
    ],
)
def test_different_content_without_a_new_revision_is_a_conflict(
    client: TestClient, revision: int, change: dict
) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(revision=2), meal_id)

    response = put(client, meal(revision=revision) | change, meal_id)

    assert response.status_code == 409
    current = response.json()["current"]
    assert (current["text"], current["kcal"], current["revision"]) == ("arroz e feijão", None, 2)


def test_a_deleted_meal_does_not_come_back(client: TestClient, session: Session) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)

    assert client.delete(f"/nutrition/meals/{meal_id}").status_code == 204
    response = put(client, meal(revision=5), meal_id)

    assert response.status_code == 410
    assert (count(session, Meal), count(session, DeletedMeal)) == (0, 1)


def test_deleting_an_unknown_id_also_leaves_the_mark(client: TestClient) -> None:
    """A exclusão pode chegar antes do envio que ficou pelo caminho."""
    meal_id = str(uuid.uuid4())

    assert client.delete(f"/nutrition/meals/{meal_id}").status_code == 204
    assert client.delete(f"/nutrition/meals/{meal_id}").status_code == 204
    assert put(client, meal(), meal_id).status_code == 410


def test_simultaneous_sends_create_one_meal(concurrent_engine: Engine) -> None:
    factory = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    meal_id, data = uuid.uuid4(), MealWrite(**meal())

    def send(_: int) -> bool:
        with factory() as session:
            return service.save(session, meal_id, data, today=date.fromisoformat(TODAY)).created

    with ThreadPoolExecutor(max_workers=8) as pool:
        created = list(pool.map(send, range(8)))

    assert created.count(True) == 1
    with factory() as session:
        assert count(session, Meal) == 1
