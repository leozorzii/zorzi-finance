"""Plano anual -> metas: prévia, confirmação (tudo ou nada) e desfazer."""

import asyncio
import json
import threading
import uuid
from collections.abc import Callable, Iterator
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.core.database import get_session
from app.importers import annual_plan
from app.main import app
from app.models import Category, Goal, GoalVersion, PlanImport, PlanImportGoal, Transaction
from app.seed import seed_defaults
from app.services import goals as goals_service
from app.services import plan_imports as service
from app.services.clock import get_today
from tests.conftest import BASE_URL, log_in
from tests.plan_workbook import Account, plan_sheet, same

TODAY = date(2026, 12, 27)
SHEET = plan_sheet()
CONTENT = SHEET.to_bytes()

RENT, POWER = "3.1.1 ALUGUEL", "3.1.2 ENERGIA"
MARKET, RESTAURANTS = "3.2.1 SUPERMERCADO", "3.2.2 RESTAURANTES"
COURSES, STREAMING, SAVINGS = "3.3.1 CURSOS", "3.4.1 STREAMING", "3.5.1 APORTES"

# Somados à mão a partir de `tests/plan_workbook.py`, sem passar pelo código testado.
EXPECTED = {
    "Alimentação": ["900.25", "850.50", *["1020.00"] * 10],
    "Educação": [None] * 3 + ["70.15"] * 6 + [None] * 3,
    "Assinaturas": ["30.30"] * 12,
    "saving": ["300.00"] * 12,
}
SKIPPED = ["1200.30", "1190.45", *["1180.80"] * 10]
TOTALS = ["2430.85", "2371.25", "2531.10", *["2601.25"] * 6, *["2531.10"] * 3]


def D(value: str | None) -> Decimal:
    return Decimal(value or 0)


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient):
    app.dependency_overrides[get_today] = lambda: TODAY


@pytest.fixture
def ids(session: Session) -> dict[str, str]:
    seed_defaults(session)
    return {c.name: str(c.id) for c in session.scalars(select(Category))}


@pytest.fixture
def choices(ids: dict[str, str]) -> dict[str, str]:
    return choices_for(ids)


def seeded_choices(session: Session) -> dict[str, str]:
    seed_defaults(session)
    return choices_for({c.name: str(c.id) for c in session.scalars(select(Category))})


def choices_for(ids: dict[str, str]) -> dict[str, str]:
    by_label = {
        RENT: "skip",
        POWER: "skip",
        MARKET: ids["Alimentação"],
        RESTAURANTS: ids["Alimentação"],
        COURSES: ids["Educação"],
        STREAMING: ids["Assinaturas"],
        SAVINGS: "saving",
    }
    return {str(SHEET.rows[label]): destination for label, destination in by_label.items()}


def send(client: TestClient, path: str, choices=None, content: bytes = CONTENT):
    data = {}
    if choices is not None:
        data["choices"] = choices if isinstance(choices, str) else json.dumps(choices)
    return client.post(path, files={"file": ("plano.xlsx", content)}, data=data)


def confirm(client: TestClient, choices, content: bytes = CONTENT) -> dict:
    response = send(client, "/plan-imports", choices, content)
    assert response.status_code == 201, response.text
    return response.json()


def count(session: Session, model) -> int:
    return session.scalar(select(func.count()).select_from(model))


def goals_by_destination(session: Session) -> dict[str, Goal]:
    names = dict(session.execute(select(Category.id, Category.name)).all())
    return {names.get(goal.category_id, goal.kind): goal for goal in session.scalars(select(Goal))}


# --- Prévia -----------------------------------------------------------------------------------


def test_preview_shows_lines_with_value_and_writes_nothing(client, session, ids):
    response = send(client, "/plan-imports/preview")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["year"] == 2027
    assert [line["name"] for line in body["lines"]] == [
        RENT, POWER, MARKET, RESTAURANTS, COURSES, STREAMING, SAVINGS,
    ]  # fmt: skip
    assert body["lines"][2] == {
        "row": SHEET.rows[MARKET],
        "name": MARKET,
        "group": "ALIMENTAÇÃO",
        "total": "10650.50",
    }
    # Sem escolha nenhuma, tudo está sem destino.
    assert [month["pending"] for month in body["months"]] == TOTALS
    assert (body["blocked_category_ids"], body["saving_blocked"]) == ([], False)
    assert count(session, Goal) == count(session, PlanImport) == 0


def test_preview_splits_every_month_by_destination(client, ids, choices):
    del choices[str(SHEET.rows[STREAMING])]

    body = send(client, "/plan-imports/preview", choices).json()

    months = body["months"]
    assert [m["month"] for m in months] == [f"2027-{n:02d}" for n in range(1, 13)]
    assert months[0] == {
        "month": "2027-01",
        "limits": "900.25",
        "saving": "300.00",
        "skipped": "1200.30",
        "pending": "30.30",
        "total": "2430.85",
    }
    assert months[3]["limits"] == "1090.15"  # Alimentação + Educação em abril
    for month in months:
        parts = sum(D(month[key]) for key in ("limits", "saving", "skipped", "pending"))
        assert parts == D(month["total"])
    assert body["year_total"]["total"] == str(sum(map(D, TOTALS)))
    assert body["year_total"]["skipped"] == str(sum(map(D, SKIPPED)))


def test_preview_blocks_what_already_has_a_monthly_goal(client, session, ids):
    for body in (
        {"kind": "category", "category_id": ids["Alimentação"], "amount": "1.00"},
        {"kind": "category", "category_id": ids["Lazer"], "amount": "1.00", "period": "week"},
        {"kind": "saving", "amount": "1.00"},
        {"kind": "total", "amount": "1.00"},
    ):
        assert client.post("/goals", json=body).status_code == 201
    saving = goals_by_destination(session)["saving"]
    client.delete(f"/goals/{saving.id}")  # encerrada sem passado: some da tela Metas

    body = send(client, "/plan-imports/preview").json()

    assert body["blocked_category_ids"] == [ids["Alimentação"]]
    assert body["saving_blocked"] is True


# --- Confirmação ------------------------------------------------------------------------------


def test_every_cent_reaches_the_right_goal_or_stays_out(client, session, engine, choices):
    """Lê as metas do banco, por destino e por mês: só somar o mês não veria uma troca."""
    result = confirm(client, choices)

    assert result["goals"] == 4
    with Session(engine) as fresh:
        goals = goals_by_destination(fresh)
        assert set(goals) == set(EXPECTED)
        for index in range(12):
            month = date(2027, index + 1, 1)
            saved = {
                name: goals_service.target_for(goal.versions, month) for name, goal in goals.items()
            }
            assert saved == {
                name: None if amounts[index] is None else D(amounts[index])
                for name, amounts in EXPECTED.items()
            }
            assert sum(v or 0 for v in saved.values()) + D(SKIPPED[index]) == D(TOTALS[index])
        assert all((goal.period == "month") for goal in goals.values())
        assert count(fresh, Transaction) == 0


def test_preview_and_database_agree(client, session, choices):
    """As mesmas escolhas, mês a mês: o que a tela mostrou é o que foi gravado."""
    months = send(client, "/plan-imports/preview", choices).json()["months"]
    confirm(client, choices)

    goals = goals_by_destination(session)
    for index, shown in enumerate(months):
        saved = {
            name: goals_service.target_for(goal.versions, date(2027, index + 1, 1)) or 0
            for name, goal in goals.items()
        }
        assert D(shown["saving"]) == saved.pop("saving")
        assert D(shown["limits"]) == sum(saved.values())
        assert (shown["skipped"], shown["pending"]) == (SKIPPED[index], "0.00")


def test_goals_are_written_in_a_fixed_order(client, choices, ids, monkeypatch):
    """Duas confirmações gravando na ordem inversa uma da outra travariam no Postgres (deadlock)."""
    orders = []
    original = goals_service.new_goal

    def record(*args, **kwargs):
        orders[-1].append(kwargs["category_id"])
        return original(*args, **kwargs)

    monkeypatch.setattr(goals_service, "new_goal", record)
    food, courses = str(SHEET.rows[MARKET]), str(SHEET.rows[COURSES])
    swapped = choices | {food: choices[courses], courses: choices[food]}
    for chosen in (choices, swapped):
        orders.append([])
        client.delete(f"/plan-imports/{confirm(client, chosen)['id']}")

    assert orders[0] == orders[1]


def test_versions_are_minimal_and_end_with_the_year(client, session, choices):
    confirm(client, choices)

    versions = {
        name: [(v.starts_on, v.amount) for v in goal.versions]
        for name, goal in goals_by_destination(session).items()
    }
    end = (date(2028, 1, 1), None)
    assert versions == {
        "Alimentação": [
            (date(2027, 1, 1), D("900.25")),
            (date(2027, 2, 1), D("850.50")),
            (date(2027, 3, 1), D("1020.00")),
            end,
        ],
        # Vazia desde outubro: não precisa de outra em janeiro.
        "Educação": [(date(2027, 4, 1), D("70.15")), (date(2027, 10, 1), None)],
        "Assinaturas": [(date(2027, 1, 1), D("30.30")), end],
        "saving": [(date(2027, 1, 1), D("300.00")), end],
    }


def test_gaps_and_lines_that_take_turns():
    zero, hundred = D("0.00"), D("100.00")
    amounts = [zero, hundred, zero, hundred, hundred, *[zero] * 7]

    assert service.versions_for(2027, amounts) == [
        (date(2027, 2, 1), hundred),
        (date(2027, 3, 1), None),
        (date(2027, 4, 1), hundred),
        (date(2027, 6, 1), None),
    ]


def test_goals_screen_through_the_year(client, choices):
    confirm(client, choices)

    def alimentacao(today: date, month: str) -> dict | None:
        app.dependency_overrides[get_today] = lambda: today
        goals = client.get("/goals", params={"month": month}).json()["goals"]
        return next(
            (g for g in goals if g["category"] and g["category"]["name"] == "Alimentação"), None
        )

    january = alimentacao(date(2027, 1, 10), "2027-01")
    assert (january["ended"], january["current"]["target"]) == (False, "900.25")
    assert alimentacao(date(2027, 1, 10), "2027-02")["current"]["target"] == "850.50"
    next_year = alimentacao(date(2028, 1, 10), "2028-01")
    assert (next_year["ended"], next_year["current"]) == (True, None)
    assert next_year["history"][0]["start"] == "2027-12-01"


def test_a_line_without_destination_is_refused(client, session, choices):
    row = str(SHEET.rows[STREAMING])
    del choices[row]

    response = send(client, "/plan-imports", choices)

    assert response.status_code == 422
    assert row in response.json()["detail"]
    assert count(session, Goal) == 0


def test_skipping_everything_is_refused(client, session, choices):
    response = send(client, "/plan-imports", dict.fromkeys(choices, "skip"))

    assert response.status_code == 422
    assert count(session, PlanImport) == 0


@pytest.mark.parametrize("path", ["/plan-imports/preview", "/plan-imports"])
@pytest.mark.parametrize(
    "raw",
    [
        "não é json",
        "[]",
        '{"abc": "skip"}',
        '{"-1": "skip"}',
        '{"26": "outra coisa"}',
        '{"26": null}',
        '{"26": 1}',
    ],
)
def test_malformed_choices(client, ids, path, raw):
    assert send(client, path, raw).status_code == 422


@pytest.mark.parametrize("path", ["/plan-imports/preview", "/plan-imports"])
@pytest.mark.parametrize("zeros", ["", "0"])
def test_the_same_line_twice_is_refused(client, choices, path, zeros):
    row = SHEET.rows[MARKET]
    raw = json.dumps(choices)[:-1] + f', "{zeros}{row}": "skip"}}'

    assert send(client, path, raw).status_code == 422


@pytest.mark.parametrize("path", ["/plan-imports/preview", "/plan-imports"])
@pytest.mark.parametrize("label", ["ALIMENTAÇÃO", "3.1.3 IPTU", "TOTAL", None])
def test_choice_for_a_row_that_is_not_in_the_preview(client, choices, path, label):
    row = SHEET.rows[label] if label else 1999  # subtotal, conta vazia, total, fora da planilha

    assert send(client, path, choices | {str(row): "skip"}).status_code == 422


@pytest.mark.parametrize("path", ["/plan-imports/preview", "/plan-imports"])
@pytest.mark.parametrize("category", ["Renda", "Investimento", None])
def test_only_expense_categories(client, ids, choices, path, category):
    chosen = ids[category] if category else str(uuid.uuid4())

    response = send(client, path, choices | {str(SHEET.rows[MARKET]): chosen})

    assert response.status_code == 422


def test_existing_goal_is_a_conflict_and_does_not_change(client, session, ids, choices):
    client.post("/goals", json={"kind": "saving", "amount": "10.00"})

    response = send(client, "/plan-imports", choices)

    assert response.status_code == 409
    [goal] = session.scalars(select(Goal))
    assert [v.amount for v in goal.versions] == [D("10.00")]
    assert count(session, PlanImport) == 0


def test_ended_goal_that_left_the_screen_is_a_conflict_too(client, session, choices):
    created = client.post("/goals", json={"kind": "saving", "amount": "10.00"}).json()
    client.delete(f"/goals/{created['id']}")
    assert client.get("/goals").json()["goals"] == []

    assert send(client, "/plan-imports", choices).status_code == 409


def test_weekly_goal_of_the_same_category_is_not_a_conflict(client, session, ids, choices):
    body = {"kind": "category", "period": "week", "amount": "10.00"}
    client.post("/goals", json=body | {"category_id": ids["Alimentação"]})

    confirm(client, choices)

    assert count(session, Goal) == 5


def test_failure_on_the_last_goal_leaves_nothing(client, session, choices, monkeypatch):
    original = goals_service.new_goal
    calls = []

    def fail_on_the_fourth(*args, **kwargs):
        calls.append(1)
        if len(calls) == 4:
            raise RuntimeError("falha no meio")
        return original(*args, **kwargs)

    monkeypatch.setattr(goals_service, "new_goal", fail_on_the_fourth)
    with pytest.raises(RuntimeError):
        send(client, "/plan-imports", choices)

    session.rollback()
    for model in (Goal, GoalVersion, PlanImport, PlanImportGoal):
        assert count(session, model) == 0, model


@pytest.mark.parametrize("path", ["/plan-imports/preview", "/plan-imports"])
def test_file_errors(client, choices, path, monkeypatch):
    broken = plan_sheet([("MORADIA", [Account("3.1.1 SEGREDO", same(-5))])])
    response = send(client, path, choices, broken.to_bytes())
    assert response.status_code == 422
    assert "B" in response.json()["detail"] and "SEGREDO" not in response.text

    assert send(client, path, choices, b"x").status_code == 422
    assert send(client, path, choices, b"x" * (annual_plan.MAX_FILE_BYTES + 1)).status_code == 413
    monkeypatch.setattr(annual_plan, "MAX_UNZIPPED_BYTES", 100)
    assert send(client, path, choices).status_code == 413


@pytest.fixture
def make_session(concurrent_engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=concurrent_engine, expire_on_commit=False)


@pytest.fixture
def new_client(make_session, monkeypatch: pytest.MonkeyPatch) -> Iterator[Callable[[], TestClient]]:
    """Cria clientes já com login em que cada pedido usa a sua própria conexão com o banco."""

    def override():
        with make_session() as session:
            yield session

    app.dependency_overrides[get_session] = override
    monkeypatch.setitem(app.state._state, "session_factory", make_session)
    with make_session() as session:
        cookies = {settings.session_cookie_name: log_in(session)}
    yield lambda: TestClient(app, base_url=BASE_URL, cookies=cookies, raise_server_exceptions=False)
    app.dependency_overrides.clear()


def test_two_confirmations_at_the_same_time(make_session, new_client, monkeypatch):
    """As duas passam pela checagem antes de qualquer uma gravar, em conexões separadas."""
    with make_session() as session:
        choices = seeded_choices(session)

    original = service.blocked_destinations
    both_ready = threading.Barrier(2, timeout=10)
    first_call = threading.local()

    def check_then_wait(session):
        blocked = original(session)
        if not getattr(first_call, "done", False):  # a que perde confere de novo, sem esperar
            first_call.done = True
            both_ready.wait()
        return blocked

    monkeypatch.setattr(service, "blocked_destinations", check_then_wait)
    statuses = []

    def run() -> None:
        statuses.append(send(new_client(), "/plan-imports", choices).status_code)

    threads = [threading.Thread(target=run) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert sorted(statuses) == [201, 409]
    with make_session() as session:
        assert count(session, PlanImport) == 1
        assert count(session, Goal) == count(session, PlanImportGoal) == 4
        assert count(session, GoalVersion) == 10


def test_losing_the_race_to_a_plan_that_is_undone_right_away(client, session, ids, monkeypatch):
    """Quem perde a corrida é avisado, mesmo que a vencedora já tenha sumido na hora de conferir."""
    choices = choices_for(ids)
    confirm(client, choices)
    monkeypatch.setattr(service, "blocked_destinations", lambda _session: set())
    assert send(client, "/plan-imports", choices).status_code == 409

    monkeypatch.setattr(goals_service, "find_goal", lambda *_args: None)
    body = {"kind": "saving", "amount": "10.00"}
    assert client.post("/goals", json=body).status_code == 409
    assert count(session, Goal) == 4


def post_in_chunks(client, path: str, chunks: int, headers=()) -> tuple[int, int]:
    """Chama o app como ASGI (o TestClient junta o corpo antes). Devolve status e pedaços lidos."""
    read, sent = 0, []
    head = b'--x\r\nContent-Disposition: form-data; name="file"; filename="p.xlsx"\r\n\r\n'

    async def receive():
        nonlocal read
        read += 1
        body = head if read == 1 else b"0" * 1024 * 1024
        return {"type": "http.request", "body": body, "more_body": read <= chunks}

    async def send_message(message) -> None:
        sent.append(message)

    token = client.cookies.get(settings.session_cookie_name)
    cookie = f"{settings.session_cookie_name}={token}".encode()
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "scheme": "https",
        "method": "POST",
        "path": path,
        "raw_path": path.encode(),
        "root_path": "",
        "query_string": b"",
        "headers": [
            (b"host", b"localhost"),
            (b"content-type", b"multipart/form-data; boundary=x"),
            (b"cookie", cookie),
            *headers,
        ],
        "client": ("127.0.0.1", 1),
        "server": ("localhost", 443),
    }
    asyncio.run(app(scope, receive, send_message))
    return sent[0]["status"], read


@pytest.mark.parametrize("path", ["/plan-imports", "/plan-imports/preview"])
def test_a_body_declared_too_big_is_refused_without_reading_it(client, path):
    headers = [(b"content-length", str(500 * 1024 * 1024).encode())]

    assert post_in_chunks(client, path, 500, headers) == (413, 0)


@pytest.mark.parametrize("path", ["/plan-imports", "/plan-imports/preview"])
def test_a_body_without_declared_size_is_cut_when_it_passes_the_limit(client, path):
    status, read = post_in_chunks(client, path, 500)

    assert status == 413
    assert read <= 8


def test_a_file_of_exactly_the_limit_is_not_refused_by_its_size(client, choices):
    content = b"x" * annual_plan.MAX_FILE_BYTES

    assert send(client, "/plan-imports/preview", choices, content).status_code == 422


@pytest.mark.parametrize("path", ["/plan-imports", "/plan-imports/preview"])
def test_invalid_form_never_echoes_what_was_sent(client, path):
    """O 422 padrão do FastAPI devolve o conteúdo recebido; aqui ele teria nomes e valores."""
    response = client.post(path, data={"file": "ALUGUEL PARTICULAR 1987,65", "choices": "{}"})

    assert response.status_code == 422
    assert "PARTICULAR" not in response.text
    assert isinstance(response.json()["detail"], str)


# --- Histórico e desfazer ---------------------------------------------------------------------


def test_list_and_undo(client, session, choices):
    created = confirm(client, choices)

    [entry] = client.get("/plan-imports").json()
    assert (entry["id"], entry["filename"], entry["year"]) == (created["id"], "plano.xlsx", 2027)
    assert entry["goals"] == 4

    response = client.delete(f"/plan-imports/{created['id']}")

    assert response.json() == {"removed": 4, "kept": 0}
    for model in (Goal, GoalVersion, PlanImport, PlanImportGoal):
        assert count(session, model) == 0, model
    confirm(client, choices)  # e dá para importar de novo


def test_undo_keeps_goals_edited_or_ended_later(client, session, ids, choices):
    created = confirm(client, choices)
    goals = goals_by_destination(session)
    app.dependency_overrides[get_today] = lambda: date(2027, 3, 5)
    client.put(f"/goals/{goals['Alimentação'].id}", json={"amount": "999.00"})
    client.delete(f"/goals/{goals['saving'].id}")

    response = client.delete(f"/plan-imports/{created['id']}")

    assert response.json() == {"removed": 2, "kept": 2}
    session.expire_all()
    left = goals_by_destination(session)
    assert set(left) == {"Alimentação", "saving"}
    assert left["Alimentação"].versions[-1].amount == D("999.00")
    assert client.get("/plan-imports").json() == []


def test_undo_never_touches_other_goals(client, session, ids, choices):
    client.post("/goals", json={"kind": "total", "amount": "10.00"})
    created = confirm(client, choices)

    client.delete(f"/plan-imports/{created['id']}")

    assert set(goals_by_destination(session)) == {"total"}


def test_undo_sees_an_edit_made_at_the_last_moment(client, session, engine, choices, monkeypatch):
    """A comparação lê as versões depois de travar: a edição que entrou antes da trava conta."""
    created = confirm(client, choices)
    food = goals_by_destination(session)["Alimentação"].id
    original = service._saved_versions

    def read_then_edit(session, plan_import_id):
        saved = original(session, plan_import_id)
        with Session(engine) as other:
            goal = other.get(Goal, food)
            goals_service.set_amount(goal, D("999.00"), date(2027, 1, 1))
            other.commit()
        return saved

    monkeypatch.setattr(service, "_saved_versions", read_then_edit)

    assert client.delete(f"/plan-imports/{created['id']}").json() == {"removed": 3, "kept": 1}


@pytest.mark.parametrize("edit", ["update", "insert", "end"])
def test_edit_during_the_undo_waits_and_is_told(make_session, new_client, monkeypatch, edit):
    """A edição chega entre a comparação e a exclusão: ela espera e recebe 404, em vez de sumir."""
    app.dependency_overrides[get_today] = lambda: date(2027, 1, 5)
    client = new_client()
    with make_session() as session:
        created = confirm(client, seeded_choices(session))
        saving = goals_by_destination(session)["saving"].id
    statuses = []

    def change() -> None:
        body = {"amount": "999.00", "starts_on": "2027-01-01" if edit == "update" else "2027-05-01"}
        url = f"/goals/{saving}"
        response = client.delete(url) if edit == "end" else client.put(url, json=body)
        statuses.append(response.status_code)

    original = service._lock_versions
    original_lock = goals_service.lock_goal
    at_the_lock = threading.Event()
    thread = threading.Thread(target=change)

    def lock_goal(*args):
        at_the_lock.set()
        return original_lock(*args)

    def lock_then_edit(session, goal_ids):
        versions = original(session, goal_ids)
        thread.start()
        assert at_the_lock.wait(timeout=10)
        thread.join(timeout=1)  # se a trava não segurasse, daria tempo de a edição terminar
        assert statuses == [], "a edição passou pela trava"
        return versions

    monkeypatch.setattr(goals_service, "lock_goal", lock_goal)
    monkeypatch.setattr(service, "_lock_versions", lock_then_edit)
    response = client.delete(f"/plan-imports/{created['id']}")
    thread.join(timeout=30)

    assert response.json() == {"removed": 4, "kept": 0}
    assert statuses == [404]


def test_undo_with_the_database_busy(client, session, choices, monkeypatch):
    """No SQLite, outra gravação demorada faz esta desistir: é um aviso, e nada muda."""
    created = confirm(client, choices)

    def busy(*_args):
        raise OperationalError("DELETE", {}, Exception("database is locked"))

    monkeypatch.setattr(service, "_lock_versions", busy)
    response = client.delete(f"/plan-imports/{created['id']}")

    assert response.status_code == 409
    assert "Tente de novo" in response.json()["detail"]
    assert (count(session, PlanImport), count(session, Goal)) == (1, 4)


def test_undo_unknown_import(client):
    assert client.delete(f"/plan-imports/{uuid.uuid4()}").status_code == 404
