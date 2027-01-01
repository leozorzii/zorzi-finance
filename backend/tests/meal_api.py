"""Atalhos dos testes de nutrição. Tudo inventado."""

import uuid

from fastapi.testclient import TestClient

TODAY = "2027-01-06"
YESTERDAY = "2027-01-05"


def meal(**changes) -> dict:
    return {"day": TODAY, "eaten_at": "12:40", "text": "arroz e feijão", "revision": 1} | changes


def put(client: TestClient, body: dict, meal_id: str | None = None):
    return client.put(f"/nutrition/meals/{meal_id or uuid.uuid4()}", json=body)


def favorite(client: TestClient, text: str, **changes) -> dict:
    response = client.post("/nutrition/favorites", json={"text": text} | changes)
    assert response.status_code == 201, response.text
    return response.json()
