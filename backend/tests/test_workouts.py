"""Faixas, datas, histórico e o que o aparelho baixa para registrar."""

import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.clock import get_today
from tests.workout_api import TODAY, a_set, activity, exercise, put, strength, template


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


@pytest.mark.parametrize(
    ("typed", "stored"),
    [(None, None), ("0", None), ("0.00", None), ("0.01", "0.01"), ("1000", "1000.00")],
)
def test_weight_limits(client: TestClient, typed: str | None, stored: str | None) -> None:
    bench = exercise(client)

    response = put(client, strength(bench, sets=[a_set(bench, weight=typed)]))

    assert response.status_code == 201, response.text
    assert response.json()["sets"][0]["weight_kg"] == stored


@pytest.mark.parametrize("weight", ["1000.01", "-1", "40.125", "40,5", "NaN", "1e2", 40.5])
def test_bad_weight(client: TestClient, weight) -> None:
    bench = exercise(client)

    assert put(client, strength(bench, sets=[a_set(bench, weight=weight)])).status_code == 422


@pytest.mark.parametrize(
    "changes",
    [
        {"duration_minutes": None},
        {"duration_minutes": 0},
        {"duration_minutes": 601},
        {"effort": 0},
        {"effort": 11},
        {"note": "x" * 501},
        {"note": "antes\x00depois"},
        {"title": "   "},
        {"title": "x" * 61},
        {"title": "a​b"},
        {"day": "2027-01-07"},  # amanhã
        {"day": "1999-12-31"},
        {"started_at": "2027-01-06T10:00:00"},  # sem fuso
        {"device_seq": 0},
        {"base_version": -1},
        {"kind": "yoga"},
        {"surpresa": 1},
    ],
)
def test_bad_activity(client: TestClient, changes: dict) -> None:
    assert put(client, activity(**changes)).status_code == 422


def test_activity_has_no_sets_and_strength_needs_them(client: TestClient) -> None:
    bench = exercise(client)

    assert put(client, activity(sets=[a_set(bench)])).status_code == 422
    assert put(client, strength(bench, sets=[])).status_code == 422


def test_bad_sets(client: TestClient) -> None:
    bench = exercise(client)
    twice = a_set(bench)

    for sets in (
        [a_set(bench, reps=0)],
        [a_set(bench, reps=1000)],
        [a_set(bench, number=0)],
        [a_set(bench), a_set(bench)],  # mesma série do mesmo exercício
        [twice, twice | {"set_number": 2}],  # mesmo id
        [a_set(str(uuid.uuid4()))],  # exercício que não existe
        [a_set(bench, number=n) for n in range(1, 202)],
    ):
        assert put(client, strength(bench, sets=sets)).status_code == 422, sets[:2]


def test_the_note_keeps_its_line_breaks(client: TestClient) -> None:
    response = put(client, activity(note="primeira\nsegunda"))

    assert (response.status_code, response.json()["note"]) == (201, "primeira\nsegunda")


def test_a_body_over_64_kb_is_refused(client: TestClient) -> None:
    assert put(client, activity(note="x" * 70_000)).status_code == 413


def test_an_unknown_template_is_dropped(client: TestClient) -> None:
    response = put(client, activity(template_id=str(uuid.uuid4())))

    assert (response.status_code, response.json()["template_id"]) == (201, None)


def test_times_come_back_in_utc(client: TestClient) -> None:
    body = activity(
        started_at="2027-01-05T23:50:00-03:00",
        finished_at="2027-01-06T00:40:00-03:00",
        day="2027-01-05",
    )
    workout_id = str(uuid.uuid4())
    put(client, body, workout_id)

    saved = client.get(f"/workouts/{workout_id}").json()

    assert saved["day"] == "2027-01-05"  # cruzou a meia-noite: fica no dia em que começou
    assert saved["started_at"] == "2027-01-06T02:50:00Z"
    assert saved["finished_at"] == "2027-01-06T03:40:00Z"
    assert saved["created_at"].endswith("Z")


def test_history_goes_from_new_to_old_in_pages(client: TestClient) -> None:
    for day, hour, title in (
        ("2027-01-04", "10", "a"),
        ("2027-01-06", "08", "c"),
        ("2027-01-06", "19", "d"),
        ("2027-01-05", "10", "b"),
    ):
        put(client, activity(title=title, day=day, started_at=f"{day}T{hour}:00:00Z"))

    titles, before = [], None
    for _ in range(3):
        params = {"limit": 2} | ({"before": before} if before else {})
        page = client.get("/workouts", params=params).json()
        titles += [w["title"] for w in page["workouts"]]
        before = page["next_before"]
        if before is None:
            break

    assert titles == ["d", "c", "b", "a"]


def test_history_refuses_bad_paging(client: TestClient) -> None:
    assert client.get("/workouts", params={"limit": 51}).status_code == 422
    assert client.get("/workouts", params={"before": "ontem"}).status_code == 422
    assert client.get(f"/workouts/{uuid.uuid4()}").status_code == 404


def test_exercise_history(client: TestClient) -> None:
    bench, squat = exercise(client), exercise(client, "Agachamento")
    put(client, strength(bench, day="2027-01-04", sets=[a_set(bench, reps=8)]))
    put(client, strength(squat))
    put(client, strength(bench, sets=[a_set(bench, 2), a_set(bench, 1), a_set(squat)]))

    first = client.get(f"/workouts/exercises/{bench}/history", params={"limit": 1}).json()
    rest = client.get(
        f"/workouts/exercises/{bench}/history", params={"before": first["next_before"]}
    ).json()

    assert [w["day"] for w in first["workouts"]] == [TODAY]
    assert [s["set_number"] for s in first["workouts"][0]["sets"]] == [1, 2]
    assert [s["reps"] for s in rest["workouts"][0]["sets"]] == [8]
    assert rest["next_before"] is None
    assert client.get(f"/workouts/exercises/{uuid.uuid4()}/history").status_code == 404


def test_start_data(client: TestClient) -> None:
    bench = exercise(client)
    archived = exercise(client, "Antigo")
    client.patch(f"/workouts/exercises/{archived}", json={"archived": True})
    plan = template(client, "Treino A", [bench])
    sport = template(client, "Futevôlei", kind="activity")
    client.put(
        "/workouts/schedule",
        json={"days": [{"weekday": d, "template_id": plan if d == 0 else None} for d in range(7)]},
    )
    # Três treinos com o supino: só os dois mais recentes voltam.
    for day, reps in (("2026-12-28", 6), ("2027-01-02", 7), ("2027-01-04", 8)):
        put(client, strength(bench, day=day, sets=[a_set(bench, reps=reps)]))
    put(client, activity(template_id=sport, day="2027-01-02", duration_minutes=45))
    put(client, activity(template_id=sport, day="2027-01-05", duration_minutes=90))
    put(client, activity(title="Corrida", day="2027-01-03", duration_minutes=30))

    data = client.get("/workouts/start-data").json()

    assert [e["name"] for e in data["exercises"]] == ["Supino reto"]
    assert [t["name"] for t in data["templates"]] == ["Futevôlei", "Treino A"]
    assert data["schedule"][0] == {"weekday": 0, "template_id": plan}
    (recent,) = data["recent"]
    assert recent["exercise_id"] == bench
    assert [w["sets"][0]["reps"] for w in recent["workouts"]] == [8, 7]
    assert {(d["title"], d["duration_minutes"]) for d in data["last_durations"]} == {
        ("Futevôlei", 90),
        ("Corrida", 30),
    }
    assert data["week_start"] == "2027-01-04"
    assert [w["day"] for w in data["week"]] == ["2027-01-05", "2027-01-04"]


def test_start_data_when_empty(client: TestClient) -> None:
    data = client.get("/workouts/start-data").json()

    assert data["templates"] == data["exercises"] == data["recent"] == data["week"] == []
    assert data["schedule"] == [{"weekday": d, "template_id": None} for d in range(7)]


def test_history_of_one_day(client: TestClient) -> None:
    for day, title in (("2026-11-30", "antigo"), ("2026-12-01", "outro"), ("2027-01-06", "hoje")):
        put(client, activity(title=title, day=day))

    page = client.get("/workouts", params={"day": "2026-11-30"}).json()

    assert [w["title"] for w in page["workouts"]] == ["antigo"]
    assert page["next_before"] is None
    assert client.get("/workouts", params={"day": "ontem"}).status_code == 422
