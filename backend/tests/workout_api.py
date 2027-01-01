"""Atalhos dos testes de treino. Tudo inventado."""

import uuid

from fastapi.testclient import TestClient

PHONE = str(uuid.UUID(int=1))
LAPTOP = str(uuid.UUID(int=2))
TODAY = "2027-01-06"  # uma quarta-feira


def exercise(client: TestClient, name: str = "Supino reto") -> str:
    response = client.post("/workouts/exercises", json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def template(client: TestClient, name: str, exercises: list[str] = (), kind="strength") -> str:
    body = {
        "name": name,
        "kind": kind,
        "exercises": [{"exercise_id": e, "sets": 3, "target_reps": 10} for e in exercises],
    }
    response = client.post("/workouts/templates", json=body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def a_set(exercise_id: str, number: int = 1, reps: int = 10, weight: str | None = "40.00") -> dict:
    return {
        "id": str(uuid.uuid4()),
        "exercise_id": exercise_id,
        "exercise_position": 1,
        "set_number": number,
        "reps": reps,
        "weight_kg": weight,
    }


def strength(exercise_id: str, **changes) -> dict:
    return {
        "device_id": PHONE,
        "device_seq": 1,
        "base_version": 0,
        "kind": "strength",
        "title": "Treino A",
        "day": TODAY,
        "sets": [a_set(exercise_id)],
    } | changes


def activity(**changes) -> dict:
    return {
        "device_id": PHONE,
        "device_seq": 1,
        "base_version": 0,
        "kind": "activity",
        "title": "Futevôlei",
        "day": TODAY,
        "duration_minutes": 60,
        "sets": [],
    } | changes


def put(client: TestClient, body: dict, workout_id: str | None = None):
    return client.put(f"/workouts/{workout_id or uuid.uuid4()}", json=body)
