"""Datas e horas dos históricos saem da API em UTC, com o fuso explícito (#83).

O SQLite descarta o fuso; sem ele, o navegador lê o horário como local.
"""

import json
import uuid
from datetime import UTC, datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category
from app.schemas.imports import ImportLogRead
from app.schemas.plan_import import PlanImportRead
from app.schemas.rule_run import RuleRunRead
from app.seed import seed_defaults
from tests.plan_workbook import plan_sheet

HISTORY_SCHEMAS: list[tuple[type[BaseModel], dict]] = [
    (
        ImportLogRead,
        {
            "id": uuid.uuid4(),
            "account_id": uuid.uuid4(),
            "filename": "a.csv",
            "format": "nubank_card",
            "transaction_count": 0,
            "total_credit": "0",
            "total_debit": "0",
        },
    ),
    (PlanImportRead, {"id": uuid.uuid4(), "filename": "p.xlsx", "year": 2026, "goals": 0}),
    (RuleRunRead, {"id": uuid.uuid4(), "changed": 0}),
]


@pytest.mark.parametrize(("schema", "fields"), HISTORY_SCHEMAS)
@pytest.mark.parametrize(
    "stored",
    [
        datetime(2026, 1, 2, 0, 10),  # SQLite: sem fuso, gravado em UTC
        datetime(2026, 1, 1, 21, 10, tzinfo=timezone(timedelta(hours=-3))),  # Postgres
    ],
)
def test_history_schemas_answer_in_utc(
    schema: type[BaseModel], fields: dict, stored: datetime
) -> None:
    data = schema(**fields, created_at=stored).model_dump(mode="json")

    assert data["created_at"] == "2026-01-02T00:10:00Z"


def assert_utc_between(value: str, before: datetime) -> None:
    moment = datetime.fromisoformat(value)
    assert moment.utcoffset() == timedelta(0), value
    assert before <= moment <= datetime.now(UTC)


def reread(client: TestClient, session: Session, path: str) -> list[dict]:
    session.expire_all()  # obriga a ler do banco, como numa requisição de verdade
    return client.get(path).json()


def import_card_csv(client: TestClient) -> None:
    account = client.post(
        "/accounts",
        json={
            "name": "Cartão",
            "institution": "nubank",
            "type": "credit_card",
            "closing_day": 3,
            "due_day": 10,
        },
    ).json()
    response = client.post(
        "/imports",
        data={"account_id": account["id"]},
        files={"file": ("a.csv", 'date,title,amount\n2026-03-05,Uber,"7,97"\n')},
    )
    assert response.status_code in (200, 201), response.text


def test_import_history(client: TestClient, session: Session) -> None:
    seed_defaults(session)
    before = datetime.now(UTC)
    import_card_csv(client)

    [log] = reread(client, session, "/imports")

    assert_utc_between(log["created_at"], before)


def test_rule_run_history(client: TestClient, session: Session) -> None:
    seed_defaults(session)
    import_card_csv(client)
    fun = session.scalars(select(Category).where(Category.name == "Lazer")).one()
    rule = client.post(
        "/rules",
        json={
            "name": "Uber é lazer",
            "conditions": [{"field": "description", "op": "contains", "value": "uber"}],
            "category_id": str(fun.id),
        },
    )
    assert rule.status_code == 201, rule.text
    changes = client.get("/rule-runs/preview").json()["changes"]
    keys = ("transaction_id", "from_category_id", "to_category_id")
    before = datetime.now(UTC)

    created = client.post(
        "/rule-runs", json={"changes": [{k: change[k] for k in keys} for change in changes]}
    ).json()
    [run] = reread(client, session, "/rule-runs")

    assert_utc_between(created["created_at"], before)
    assert_utc_between(run["created_at"], before)


def test_plan_import_history(client: TestClient, session: Session) -> None:
    seed_defaults(session)
    sheet = plan_sheet()
    preview = client.post("/plan-imports/preview", files={"file": ("p.xlsx", sheet.to_bytes())})
    choices = {str(line["row"]): "skip" for line in preview.json()["lines"]}
    choices[str(sheet.rows["3.5.1 APORTES"])] = "saving"
    before = datetime.now(UTC)

    response = client.post(
        "/plan-imports",
        files={"file": ("plano.xlsx", sheet.to_bytes())},
        data={"choices": json.dumps(choices)},
    )
    assert response.status_code in (200, 201), response.text
    [plan] = reread(client, session, "/plan-imports")

    assert_utc_between(response.json()["created_at"], before)
    assert_utc_between(plan["created_at"], before)
