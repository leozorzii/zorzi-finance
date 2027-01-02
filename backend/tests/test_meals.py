"""Refeições: faixas, zero × vazio, data, pacote inicial e histórico."""

import json
import uuid
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.clock import get_today
from tests.meal_api import TODAY, YESTERDAY, favorite, meal, put


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


def test_only_the_text_is_needed(client: TestClient) -> None:
    response = put(client, meal())

    assert response.status_code == 201
    assert (response.json()["kcal"], response.json()["protein_g"]) == (None, None)


def test_zero_is_a_value_and_not_empty(client: TestClient) -> None:
    body = put(client, meal(text="café puro", kcal=0, protein_g="0")).json()

    assert (body["kcal"], body["protein_g"]) == (0, "0.0")


@pytest.mark.parametrize(
    "change",
    [
        {"text": "x" * 500},
        {"text": "  " + "x" * 500 + "  "},
        {"text": "almoço 👨‍👩‍👧"},  # emoji composto não é caractere de controle
        {"kcal": 10000},
        {"protein_g": "500"},
        {"protein_g": "12.5"},
        {"eaten_at": "00:00"},
        {"day": "2000-01-01"},
    ],
)
def test_accepts_the_limits(client: TestClient, change: dict) -> None:
    assert put(client, meal() | change).status_code == 201


@pytest.mark.parametrize(
    "change",
    [
        {"text": ""},
        {"text": "   "},
        {"text": "x" * 501},
        {"text": "arroz\nfeijão"},
        {"text": "arroz\u0000"},
        {"text": "\ud800"},
        {"kcal": -1},
        {"kcal": 10001},
        {"kcal": 1.5},
        {"kcal": "600"},
        {"kcal": True},
        {"protein_g": 35},
        {"protein_g": "-1"},
        {"protein_g": "500.1"},
        {"protein_g": "12.55"},
        {"protein_g": "12,5"},
        {"eaten_at": "24:00"},
        {"eaten_at": "12:40:30"},
        {"eaten_at": "12:40-03:00"},
        {"day": "1999-12-31"},
        {"day": "2027-01-07"},
        {"device_seq": 0},
        {"base_version": -1},
        {"device_id": "celular"},
        {"outro": 1},
    ],
)
def test_refuses_invalid_data(client: TestClient, change: dict) -> None:
    body = meal() | change
    # `\ud800` não vira JSON pelo cliente de testes: vai escapado, como um cliente mandaria.
    response = client.put(
        f"/nutrition/meals/{uuid.uuid4()}",
        content=json.dumps(body),
        headers={"Content-Type": "application/json"},
    )

    assert response.status_code == 422, response.text


def test_a_big_body_is_refused(client: TestClient) -> None:
    assert put(client, meal(text="x" * 20_000)).status_code == 413


def test_start_data_of_an_empty_app(client: TestClient) -> None:
    assert client.get("/nutrition/start-data").json() == {
        "today": TODAY,
        "favorites": [],
        "recent": [],
        "today_meals": [],
        "yesterday_meals": [],
    }


def test_start_data_brings_today_and_yesterday_in_time_order(client: TestClient) -> None:
    put(client, meal(text="jantar", eaten_at="20:00"))
    put(client, meal(text="café", eaten_at="07:10"))
    put(client, meal(text="almoço", day=YESTERDAY))
    put(client, meal(text="antigo", day="2027-01-01"))

    data = client.get("/nutrition/start-data").json()

    assert [m["text"] for m in data["today_meals"]] == ["café", "jantar"]
    assert [m["text"] for m in data["yesterday_meals"]] == ["almoço"]


def test_recent_has_distinct_texts_without_the_favorites(client: TestClient) -> None:
    """Até 6: o aparelho ainda tira o que aparece em "Ontem" e mostra 5."""
    favorite(client, "Iogurte com banana")
    put(client, meal(text="iogurte com BANANA", eaten_at="23:00"))
    put(client, meal(text="Omelete", day="2027-01-01", kcal=300))
    put(client, meal(text="omelete", day="2027-01-02", kcal=350))
    for hour in range(6):
        put(client, meal(text=f"prato {hour}", eaten_at=f"0{hour}:00"))

    recent = client.get("/nutrition/start-data").json()["recent"]

    assert [r["text"] for r in recent] == [f"prato {hour}" for hour in (5, 4, 3, 2, 1, 0)]

    put(client, meal(text="prato 6", eaten_at="06:00"))
    recent = client.get("/nutrition/start-data").json()["recent"]
    assert [r["text"] for r in recent][0] == "prato 6"
    assert len(recent) == 6


def test_recent_keeps_the_values_of_the_last_time(client: TestClient) -> None:
    put(client, meal(text="Omelete", day="2027-01-01", kcal=300))
    put(client, meal(text="omelete", day="2027-01-02", kcal=350, protein_g="20"))

    recent = client.get("/nutrition/start-data").json()["recent"]

    assert recent == [{"text": "omelete", "kcal": 350, "protein_g": "20.0"}]


def test_history_pages_by_whole_days(client: TestClient) -> None:
    for day in ("2027-01-01", "2027-01-03", "2027-01-06"):
        put(client, meal(day=day, text="jantar", eaten_at="20:00"))
        put(client, meal(day=day, text="café", eaten_at="07:00"))

    first = client.get("/nutrition/meals?limit=2").json()

    assert [d["day"] for d in first["days"]] == ["2027-01-06", "2027-01-03"]
    assert [m["text"] for m in first["days"][0]["meals"]] == ["café", "jantar"]
    assert first["next_before"] == "2027-01-03"
    second = client.get(f"/nutrition/meals?limit=2&before={first['next_before']}").json()
    assert [d["day"] for d in second["days"]] == ["2027-01-01"]
    assert len(second["days"][0]["meals"]) == 2
    assert second["next_before"] is None


@pytest.mark.parametrize("query", ["limit=0", "limit=32", "before=ontem"])
def test_history_refuses_bad_parameters(client: TestClient, query: str) -> None:
    assert client.get(f"/nutrition/meals?{query}").status_code == 422
