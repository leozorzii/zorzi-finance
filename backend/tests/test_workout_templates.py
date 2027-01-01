"""Exercícios, fichas e a divisão semanal."""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import workout_plan
from app.services.clock import get_today
from tests.workout_api import TODAY, exercise, put, strength, template


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


def week(**days) -> dict:
    """`week(d0=id)`: a ficha de segunda; o resto é descanso."""
    return {"days": [{"weekday": d, "template_id": days.get(f"d{d}")} for d in range(7)]}


def test_exercise_names_are_unique_without_accents(client: TestClient) -> None:
    first = exercise(client, "Elevação  pélvica")

    response = client.post("/workouts/exercises", json={"name": "elevacao PELVICA"})

    assert response.status_code == 409
    assert (response.json()["exercise_id"], response.json()["archived"]) == (first, False)
    assert client.get("/workouts/exercises").json()[0]["name"] == "Elevação pélvica"


def test_archive_reactivate_and_rename(client: TestClient) -> None:
    bench = exercise(client)
    other = exercise(client, "Remada")

    assert client.patch(f"/workouts/exercises/{bench}", json={"archived": True}).status_code == 200
    taken = client.post("/workouts/exercises", json={"name": "Supino reto"})
    assert (taken.status_code, taken.json()["archived"]) == (409, True)
    back = client.patch(f"/workouts/exercises/{bench}", json={"archived": False}).json()
    assert back["archived"] is False
    assert (
        client.patch(f"/workouts/exercises/{other}", json={"name": "supino reto"}).status_code
        == 409
    )
    assert (
        client.patch(f"/workouts/exercises/{bench}", json={"name": "Supino Reto"}).status_code
        == 200
    )
    assert client.patch(f"/workouts/exercises/{bench}", json={}).status_code == 422
    assert (
        client.patch(f"/workouts/exercises/{uuid.uuid4()}", json={"name": "x"}).status_code == 404
    )
    assert client.delete(f"/workouts/exercises/{bench}").status_code == 405  # nunca se apaga


def test_template_keeps_the_order_and_can_be_replaced(client: TestClient) -> None:
    bench, squat = exercise(client), exercise(client, "Agachamento")
    plan = template(client, "Treino A", [bench, squat])

    body = {
        "name": "Treino A",
        "kind": "strength",
        "exercises": [{"exercise_id": squat, "sets": 4}, {"exercise_id": bench, "sets": 2}],
    }
    response = client.put(f"/workouts/templates/{plan}", json=body)

    assert response.status_code == 200, response.text
    (saved,) = client.get("/workouts/templates").json()
    assert [(e["name"], e["sets"], e["target_reps"]) for e in saved["exercises"]] == [
        ("Agachamento", 4, None),
        ("Supino reto", 2, None),
    ]


def test_bad_templates(client: TestClient) -> None:
    bench = exercise(client)
    template(client, "Treino A")
    one = {"exercise_id": bench, "sets": 3}

    def post(**changes):
        body = {"name": "Nova", "kind": "strength", "exercises": []} | changes
        return client.post("/workouts/templates", json=body).status_code

    assert post(name="treino a") == 409
    assert post(kind="outro") == 422
    assert post(kind="activity", exercises=[one]) == 422
    assert post(exercises=[one, one]) == 422
    assert post(exercises=[{"exercise_id": str(uuid.uuid4()), "sets": 3}]) == 422
    assert post(exercises=[one | {"sets": 0}]) == 422
    assert post(exercises=[one | {"target_reps": 0}]) == 422
    missing = client.put(
        f"/workouts/templates/{uuid.uuid4()}",
        json={"name": "x", "kind": "strength", "exercises": []},
    )
    assert missing.status_code == 404


def test_a_name_taken_at_the_same_time_is_still_a_conflict(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A conferência prévia não vê o outro pedido: quem recusa é a chave única do banco."""
    template(client, "Treino A")
    monkeypatch.setattr(workout_plan, "normalize_text", lambda _name: "não achou")

    body = {"name": "Treino A", "kind": "strength", "exercises": []}

    assert client.post("/workouts/templates", json=body).status_code == 409


def test_deleting_a_template_keeps_the_history_and_empties_the_day(client: TestClient) -> None:
    bench = exercise(client)
    plan = template(client, "Treino A", [bench])
    client.put("/workouts/schedule", json=week(d0=plan))
    workout_id = str(uuid.uuid4())
    put(client, strength(bench, template_id=plan), workout_id)

    assert client.delete(f"/workouts/templates/{plan}").status_code == 204
    assert client.delete(f"/workouts/templates/{plan}").status_code == 404

    saved = client.get(f"/workouts/{workout_id}").json()
    assert (saved["title"], saved["template_id"], len(saved["sets"])) == ("Treino A", None, 1)
    assert client.get("/workouts/schedule").json() == week()["days"]


def test_schedule_replaces_the_seven_days(client: TestClient) -> None:
    plan = template(client, "Treino A")

    response = client.put("/workouts/schedule", json=week(d2=plan))
    assert response.status_code == 200
    assert client.put("/workouts/schedule", json=week(d4=plan)).json() == week(d4=plan)["days"]

    six = {"days": week()["days"][:6]}
    repeated = {"days": [*week()["days"][:6], {"weekday": 0, "template_id": None}]}
    for body in (six, repeated, week(d0=str(uuid.uuid4()))):
        assert client.put("/workouts/schedule", json=body).status_code == 422
    assert client.get("/workouts/schedule").json() == week(d4=plan)["days"]
