"""N1e: uma regra ruim gravada no banco não pode derrubar a importação."""

import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.seed import seed_defaults

FIXTURE = (Path(__file__).parent / "fixtures" / "nubank_card_sample.csv").read_bytes()


def text_rule(op: str, value: str) -> list[dict]:
    return [{"field": "description", "op": op, "value": value}]


@pytest.fixture
def card_id(client: TestClient, session: Session) -> str:
    seed_defaults(session)
    account = {
        "name": "Cartão",
        "type": "credit_card",
        "institution": "nubank",
        "closing_day": 3,
        "due_day": 10,
    }
    return client.post("/accounts", json=account).json()["id"]


def add_rule(session: Session, name: str, conditions, category_id: str | None = None) -> None:
    lazer = session.scalars(select(Category.id).where(Category.name == "Lazer")).one()
    session.add(
        Rule(
            name=name,
            priority=1,
            conditions=conditions,
            actions={"set_category": category_id or str(lazer)},
        )
    )
    session.commit()


def upload(client: TestClient, path: str, account_id: str):
    return client.post(
        path,
        data={"account_id": account_id},
        files={"file": ("fatura.csv", FIXTURE, "text/csv")},
    )


@pytest.mark.parametrize(
    "conditions",
    [
        text_rule("regex", "(uber"),
        text_rule("parecido", "uber"),
        [{"field": "cor", "op": "contains", "value": "x"}],
        [{"field": "amount", "op": "lt", "value": "NaN"}],
        ["não é um objeto"],
        {"field": "description"},
    ],
)
def test_broken_rule_is_skipped_with_a_warning_and_the_import_goes_on(
    client: TestClient, session: Session, card_id: str, conditions
) -> None:
    add_rule(session, "Regra quebrada", conditions)

    preview = upload(client, "/imports/preview", card_id)

    assert preview.status_code == 200, preview.text
    assert len(preview.json()["rows"]) == 11
    [warning] = preview.json()["warnings"]
    assert "Regra quebrada" in warning
    confirm = upload(client, "/imports", card_id)
    assert confirm.status_code == 201
    assert confirm.json()["imported"] == 11
    assert len(confirm.json()["warnings"]) == 1


def test_rule_pointing_to_a_missing_category_is_skipped_too(
    client: TestClient, session: Session, card_id: str
) -> None:
    """Antes, a categoria inexistente só estourava (erro 500) na hora de gravar."""
    add_rule(session, "Aponta para o nada", text_rule("contains", "UBER"), str(uuid.uuid4()))

    preview = upload(client, "/imports/preview", card_id)

    assert "Aponta para o nada" in preview.json()["warnings"][0]
    assert upload(client, "/imports", card_id).status_code == 201


def test_no_warnings_when_every_rule_is_fine(client: TestClient, card_id: str) -> None:
    assert upload(client, "/imports/preview", card_id).json()["warnings"] == []
