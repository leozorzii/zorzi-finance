"""Reenviar sem duplicar: a tabela da spec 0101, exclusão e envios simultâneos."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, inspect, select
from sqlalchemy.orm import Session, sessionmaker

from app.main import app
from app.models import DeletedWorkout, Workout, WorkoutSet
from app.schemas.workout import WorkoutWrite
from app.services import workouts as service
from app.services.clock import get_today
from tests.workout_api import LAPTOP, TODAY, a_set, activity, exercise, put, strength


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


def count(session: Session, model) -> int:
    return session.scalar(select(func.count()).select_from(model))


def test_a_new_id_creates_version_one(client: TestClient) -> None:
    bench = exercise(client)
    workout_id = str(uuid.uuid4())

    response = put(client, strength(bench), workout_id)

    assert response.status_code == 201
    assert response.json()["version"] == 1
    assert client.get(f"/workouts/{workout_id}").json()["sets"][0]["weight_kg"] == "40.00"


def test_repeating_the_same_request_changes_nothing(client: TestClient, session: Session) -> None:
    body = strength(exercise(client))
    workout_id = str(uuid.uuid4())
    put(client, body, workout_id)

    response = put(client, body, workout_id)

    assert (response.status_code, response.json()["version"]) == (200, 1)
    assert (count(session, Workout), count(session, WorkoutSet)) == (1, 1)


def test_the_same_device_replaces_even_with_an_old_base_version(client: TestClient) -> None:
    """A resposta do primeiro envio se perdeu: o aparelho ainda acha que nunca enviou."""
    bench = exercise(client)
    workout_id = str(uuid.uuid4())
    first = strength(bench)
    put(client, first, workout_id)

    second = strength(bench, device_seq=2, sets=[*first["sets"], a_set(bench, 2)])
    response = put(client, second, workout_id)

    assert (response.status_code, response.json()["version"]) == (200, 2)
    assert [s["set_number"] for s in response.json()["sets"]] == [1, 2]


def test_a_late_request_from_the_same_device_is_ignored(client: TestClient) -> None:
    bench = exercise(client)
    workout_id = str(uuid.uuid4())
    put(client, strength(bench, device_seq=5, title="Novo"), workout_id)

    response = put(client, strength(bench, device_seq=4, title="Velho"), workout_id)

    assert response.status_code == 200
    assert (response.json()["title"], response.json()["version"]) == ("Novo", 1)


def test_another_device_replaces_with_the_current_version(client: TestClient) -> None:
    bench = exercise(client)
    workout_id = str(uuid.uuid4())
    put(client, strength(bench, device_seq=9), workout_id)

    other = strength(bench, device_id=LAPTOP, device_seq=1, base_version=1, title="No outro")
    response = put(client, other, workout_id)

    assert (response.status_code, response.json()["version"]) == (200, 2)
    assert response.json()["title"] == "No outro"


def test_another_device_with_an_old_version_gets_409_and_the_current(client: TestClient) -> None:
    bench = exercise(client)
    workout_id = str(uuid.uuid4())
    put(client, strength(bench, title="Do celular"), workout_id)

    stale = strength(bench, device_id=LAPTOP, base_version=0, title="Do computador")
    response = put(client, stale, workout_id)

    assert response.status_code == 409
    assert response.json()["detail"]
    assert response.json()["current"]["title"] == "Do celular"
    assert response.json()["current"]["version"] == 1

    kept = put(client, stale | {"base_version": 1}, workout_id)
    assert (kept.status_code, kept.json()["title"]) == (200, "Do computador")


def test_a_deleted_workout_is_not_brought_back(client: TestClient, session: Session) -> None:
    body = strength(exercise(client))
    workout_id = str(uuid.uuid4())
    put(client, body, workout_id)

    assert client.delete(f"/workouts/{workout_id}").status_code == 204
    assert client.delete(f"/workouts/{workout_id}").status_code == 204
    response = put(client, body | {"device_seq": 2}, workout_id)

    assert response.status_code == 410
    assert client.get(f"/workouts/{workout_id}").status_code == 404
    assert (count(session, Workout), count(session, WorkoutSet)) == (0, 0)


def test_deleting_an_unknown_id_also_leaves_the_mark(client: TestClient, session: Session) -> None:
    workout_id = str(uuid.uuid4())

    assert client.delete(f"/workouts/{workout_id}").status_code == 204

    assert put(client, activity(), workout_id).status_code == 410
    assert count(session, DeletedWorkout) == 1


def test_a_set_id_used_by_another_workout_is_refused(client: TestClient, session: Session) -> None:
    body = strength(exercise(client))
    put(client, body)

    response = put(client, body)

    assert response.status_code == 422
    assert count(session, Workout) == 1


def test_the_saved_workout_is_not_reread_outside_the_lock(
    client: TestClient, session: Session
) -> None:
    """Reler depois do lock devolveria a versão (ou a exclusão) de outro aparelho."""
    data = WorkoutWrite.model_validate(activity())
    workout_id = uuid.uuid4()

    for _ in ("cria", "repete"):
        saved = service.save(session, workout_id, data, today=date.fromisoformat(TODAY))

        assert not inspect(saved.workout).expired


def test_the_same_request_at_the_same_time_creates_one_workout(
    concurrent_engine: Engine,
) -> None:
    sessions = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    workout_id = uuid.uuid4()
    data = WorkoutWrite.model_validate(activity())

    def send(_: int) -> bool:
        with sessions() as session:
            return service.save(session, workout_id, data, today=date.fromisoformat(TODAY)).created

    with ThreadPoolExecutor(max_workers=8) as pool:
        created = list(pool.map(send, range(8)))

    assert sum(created) == 1
    with sessions() as session:
        assert count(session, Workout) == 1
