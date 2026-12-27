"""Metas com valores futuros, como as que nascem de um plano anual."""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.main import app
from app.models import Category, Goal, GoalVersion
from app.seed import seed_defaults
from app.services import goals as service
from app.services.clock import get_today


def D(value: str) -> Decimal:
    return Decimal(value)


@pytest.fixture
def categories(session: Session) -> dict[str, Category]:
    seed_defaults(session)
    return {c.name: c for c in session.scalars(select(Category))}


@pytest.fixture
def at(client: TestClient):
    """Escolhe que dia é hoje."""

    def _at(day: date) -> None:
        app.dependency_overrides[get_today] = lambda: day

    return _at


@pytest.fixture
def planned(session: Session, categories: dict[str, Category]) -> Goal:
    """Educação de abril a setembro de 2027, como na planilha: nada antes nem depois."""
    goal = service.new_goal(
        session, kind="category", period="month", category_id=categories["Educação"].id
    )
    goal.versions = [
        GoalVersion(starts_on=date(2027, 4, 1), amount=D("70.00")),
        GoalVersion(starts_on=date(2027, 8, 1), amount=D("90.00")),
        GoalVersion(starts_on=date(2027, 10, 1), amount=None),
    ]
    session.commit()
    return goal


def listing(client: TestClient, month: str) -> list[dict]:
    response = client.get("/goals", params={"month": month})
    assert response.status_code == 200, response.text
    return response.json()["goals"]


@pytest.mark.parametrize(
    ("today", "ended"),
    [
        (date(2026, 12, 27), False),  # ainda vai começar
        (date(2027, 4, 1), False),
        (date(2027, 9, 30), False),  # último mês com valor
        (date(2027, 10, 1), True),
        (date(2028, 4, 1), True),
    ],
)
def test_a_goal_ends_only_when_no_value_is_left(planned, today, ended):
    assert service.is_ended(planned, today) is ended


def test_a_gap_in_the_middle_is_not_the_end(session, planned):
    planned.versions.append(GoalVersion(starts_on=date(2027, 12, 1), amount=D("50.00")))

    assert service.is_ended(planned, date(2027, 10, 15)) is False


def test_list_does_not_call_a_future_goal_ended(client, at, planned):
    at(date(2027, 1, 10))

    [january] = listing(client, "2027-01")
    [april] = listing(client, "2027-04")

    assert (january["ended"], january["current"]) == (False, None)
    assert april["current"]["target"] == "70.00"


def test_list_exposes_versions_so_the_screen_can_warn(client, at, planned):
    at(date(2027, 5, 10))

    [goal] = listing(client, "2027-05")

    assert goal["this_period"] == "2027-05-01"
    assert goal["versions"] == [
        {"starts_on": "2027-04-01", "amount": "70.00"},
        {"starts_on": "2027-08-01", "amount": "90.00"},
        {"starts_on": "2027-10-01", "amount": None},
    ]


def test_this_period_of_a_weekly_goal_is_monday(client, at, categories):
    at(date(2027, 5, 12))  # quarta-feira
    delivery = str(categories["Delivery"].id)
    body = {"kind": "category", "period": "week", "category_id": delivery, "amount": "1.00"}
    client.post("/goals", json=body)

    [goal] = listing(client, "2027-05")

    assert goal["this_period"] == "2027-05-10"


def test_creating_over_a_future_goal_is_a_conflict(client, at, planned):
    body = {
        "kind": "category",
        "period": "month",
        "category_id": str(planned.category_id),
        "amount": "1.00",
    }
    at(date(2027, 1, 10))
    assert client.post("/goals", json=body).status_code == 409

    at(date(2027, 11, 10))  # agora sim, encerrada: pode voltar
    assert client.post("/goals", json=body).status_code == 201


def test_new_goal_does_not_commit(session, categories):
    service.new_goal(session, kind="saving", period="month", category_id=None)

    session.rollback()

    assert session.scalar(select(func.count()).select_from(Goal)) == 0


def test_new_goal_refuses_an_income_category(session, categories):
    with pytest.raises(service.GoalError, match="categoria de gasto"):
        service.new_goal(
            session, kind="category", period="month", category_id=categories["Renda"].id
        )


@pytest.mark.parametrize("today", [date(2027, 1, 10), date(2028, 1, 10)])
def test_losing_the_race_to_a_planned_goal_is_a_conflict(
    client, at, categories, monkeypatch, today
):
    """Quem ganhou a corrida foi um plano, do ano atual ou de um que já passou: 409, não 500."""
    at(today)
    education = categories["Educação"].id
    find_goal = service.find_goal

    def find_then_insert(session, kind, period, category_id):
        found = find_goal(session, kind, period, category_id)
        monkeypatch.setattr(service, "find_goal", find_goal)
        with Session(session.get_bind()) as other:
            goal = service.new_goal(other, kind=kind, period=period, category_id=category_id)
            goal.versions = [
                GoalVersion(starts_on=date(2027, 4, 1), amount=D("70.00")),
                GoalVersion(starts_on=date(2027, 10, 1), amount=None),
            ]
            other.commit()
        return found

    monkeypatch.setattr(service, "find_goal", find_then_insert)
    body = {"kind": "category", "period": "month", "category_id": str(education), "amount": "1.00"}

    assert client.post("/goals", json=body).status_code == 409
