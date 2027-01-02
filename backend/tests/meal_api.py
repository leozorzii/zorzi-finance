"""Atalhos dos testes de nutrição. Tudo inventado."""

import uuid

from fastapi.testclient import TestClient

TODAY = "2027-01-06"
YESTERDAY = "2027-01-05"
PHONE = "11111111-1111-4111-8111-111111111111"
COMPUTER = "22222222-2222-4222-8222-222222222222"


def meal(**changes) -> dict:
    return {
        "day": TODAY,
        "eaten_at": "12:40",
        "text": "arroz e feijão",
        "device_id": PHONE,
        "device_seq": 1,
        "base_version": 0,
    } | changes


def put(client: TestClient, body: dict, meal_id: str | None = None):
    return client.put(f"/nutrition/meals/{meal_id or uuid.uuid4()}", json=body)


def favorite(client: TestClient, text: str, **changes) -> dict:
    response = client.post("/nutrition/favorites", json={"text": text} | changes)
    assert response.status_code == 201, response.text
    return response.json()
