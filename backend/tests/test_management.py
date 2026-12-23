from pathlib import Path

from app.seed import seed_defaults


def test_card_history_protected(client, session):
    seed_defaults(session)
    payload = {
        "type": "credit_card",
        "name": "Teste",
        "institution": "nubank",
        "closing_day": 5,
        "due_day": 10,
    }
    account = client.post("/accounts", json=payload).json()
    url = "/accounts/" + account["id"]
    content = (Path(__file__).parent / "fixtures/nubank_card_sample.csv").read_bytes()
    log = client.post(
        "/imports", data={"account_id": account["id"]}, files={"file": ("a.csv", content)}
    ).json()
    assert client.delete(url).status_code == 409
    assert client.put(url, json=payload | {"name": "Alterado"}).status_code == 200
    payload["due_day"] = 12
    assert client.put(url, json=payload).status_code == 409
    assert client.get("/accounts").json()[0]["due_day"] == 10
    rule = next(r for r in client.get("/rules").json() if r["name"] == "Apps de transporte")
    rule.pop("id")
    assert client.post("/rules/test", json=rule).json() == {"matches": 4}
    client.delete("/imports/" + log["import_id"])
    assert client.put(url, json=payload).json()["due_day"] == 12
    assert client.delete(url).status_code == 200


def test_rules_survive_reseed(client, session):
    seed_defaults(session)
    rules = client.get("/rules").json()
    ids = [r["id"] for r in rules][::-1]
    assert client.put("/rules/order", json=ids[:-1]).status_code == 409
    assert client.put("/rules/order", json=ids).status_code == 200
    removed = rules[0]
    assert client.delete("/rules/" + removed["id"]).status_code == 200
    changed = rules[1]
    rid = changed.pop("id")
    assert (
        client.put(
            "/rules/" + rid,
            json=changed | {"name": "Alterada", "is_active": False, "priority": 999},
        ).status_code
        == 200
    )
    seed_defaults(session)
    result = client.get("/rules").json()
    assert [r["id"] for r in result] == ids[:-1]
    assert not result[-1]["is_active"]
    assert result[-1]["name"] == "Alterada"
