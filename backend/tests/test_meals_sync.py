"""Reenviar sem duplicar: a tabela da spec 0104, exclusão e envios simultâneos."""

import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.main import app
from app.models import DeletedMeal, Meal
from app.schemas.meal import MealWrite
from app.services import meals as service
from app.services.clock import get_today
from tests.meal_api import COMPUTER, PHONE, TODAY, meal, put


@pytest.fixture(autouse=True)
def fixed_today(client: TestClient) -> None:
    app.dependency_overrides[get_today] = lambda: date.fromisoformat(TODAY)


def count(session: Session, model) -> int:
    return session.scalar(select(func.count()).select_from(model))


def test_a_new_id_is_created(client: TestClient) -> None:
    meal_id = str(uuid.uuid4())

    response = put(client, meal(kcal=600, protein_g="35"), meal_id)

    assert response.status_code == 201
    assert response.json() == {
        "id": meal_id,
        "day": TODAY,
        "eaten_at": "12:40",
        "text": "arroz e feijão",
        "kcal": 600,
        "protein_g": "35.0",
        "version": 1,
        "created_at": response.json()["created_at"],
    }


def test_the_same_device_replaces_even_if_the_answer_was_lost(client: TestClient) -> None:
    """A versão que o aparelho conhece ficou velha só porque a resposta não chegou."""
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)

    response = put(client, meal(device_seq=2, kcal=700), meal_id)

    assert (response.status_code, response.json()["kcal"]) == (200, 700)
    assert response.json()["version"] == 2


def test_a_late_send_from_the_same_device_changes_nothing(client: TestClient) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(device_seq=5, text="o novo"), meal_id)

    response = put(client, meal(device_seq=4, text="o velho"), meal_id)

    assert (response.status_code, response.json()["text"]) == (200, "o novo")


def test_another_device_with_the_current_version_replaces(client: TestClient) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)

    response = put(client, meal(device_id=COMPUTER, base_version=1, kcal=500), meal_id)

    assert (response.status_code, response.json()["version"]) == (200, 2)


def test_a_stale_copy_never_wins_however_much_it_was_edited(client: TestClient) -> None:
    """O caso da decisão da #153: o computador corrigiu; o celular editou várias vezes sem saber."""
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)
    put(client, meal(device_id=COMPUTER, base_version=1, text="do computador"), meal_id)

    response = put(client, meal(device_seq=9, base_version=1, text="do celular"), meal_id)

    assert response.status_code == 409
    current = response.json()["current"]
    assert (current["text"], current["version"]) == ("do computador", 2)

    # "Manter a deste aparelho": reenvia sobre a versão que veio no 409.
    chosen = meal(device_seq=10, base_version=2, text="do celular")
    kept = put(client, chosen, meal_id)
    assert (kept.status_code, kept.json()["text"], kept.json()["version"]) == (200, "do celular", 3)

    # E agora é o computador que está atrás.
    behind = meal(device_id=COMPUTER, device_seq=2, base_version=2, text="outra vez")
    assert put(client, behind, meal_id).status_code == 409


@pytest.mark.parametrize(
    "change",
    [
        {"text": "outro prato"},
        {"eaten_at": "13:00"},
        {"day": "2027-01-05"},
        {"kcal": 0},
        {"protein_g": "0"},
    ],
)
def test_another_device_without_the_current_version_is_a_conflict(
    client: TestClient, change: dict
) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)

    response = put(client, meal(device_id=COMPUTER) | change, meal_id)

    assert response.status_code == 409
    current = response.json()["current"]
    assert (current["text"], current["kcal"], current["version"]) == ("arroz e feijão", None, 1)


@pytest.mark.parametrize("device_id", [PHONE, COMPUTER])
def test_repeating_the_same_content_changes_nothing(
    client: TestClient, session: Session, device_id: str
) -> None:
    """`"55"` e `"55.0"` são o mesmo valor, e o texto é comparado já aparado."""
    meal_id = str(uuid.uuid4())
    put(client, meal(protein_g="55"), meal_id)

    again = meal(device_id=device_id, device_seq=2, protein_g="55.0", text="  arroz e feijão ")
    response = put(client, again, meal_id)

    assert (response.status_code, response.json()["version"]) == (200, 1)
    assert count(session, Meal) == 1


@pytest.mark.parametrize("confirmed_by", [PHONE, COMPUTER])
def test_a_confirmed_repeat_blocks_the_earlier_send_of_that_device(
    client: TestClient, confirmed_by: str
) -> None:
    """#172: o aparelho editou e desfez; o desfazer chegou primeiro, igual ao guardado."""
    meal_id = str(uuid.uuid4())
    put(client, meal(text="Arroz"), meal_id)
    undone = meal(device_id=confirmed_by, device_seq=3, base_version=1, text="Arroz")
    assert put(client, undone, meal_id).status_code == 200

    late = meal(device_id=confirmed_by, device_seq=2, base_version=1, text="Arroz com feijão")
    response = put(client, late, meal_id)

    assert (response.status_code, response.json()["text"]) == (200, "Arroz")
    assert response.json()["version"] == 1


def test_confirming_the_same_content_does_not_take_the_meal_from_its_writer(
    client: TestClient,
) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)
    put(client, meal(device_id=COMPUTER), meal_id)  # o computador tem o mesmo conteúdo

    # O celular segue sendo quem gravou: uma correção dele, sem ter visto a resposta, vale.
    response = put(client, meal(device_seq=2, kcal=700), meal_id)

    assert (response.status_code, response.json()["kcal"]) == (200, 700)


def test_an_earlier_send_stays_blocked_after_another_device_writes(client: TestClient) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(device_seq=3), meal_id)
    put(client, meal(device_id=COMPUTER, base_version=1, text="do computador"), meal_id)

    response = put(client, meal(device_seq=2, base_version=2, text="atrasado"), meal_id)

    assert (response.status_code, response.json()["text"]) == (200, "do computador")


def test_a_repeat_still_counts_for_the_order_of_the_device(client: TestClient) -> None:
    """Voltar ao texto anterior e depois chegar um envio atrasado: o atrasado não vale."""
    meal_id = str(uuid.uuid4())
    put(client, meal(text="a"), meal_id)
    put(client, meal(device_seq=3, text="a"), meal_id)

    response = put(client, meal(device_seq=2, text="b"), meal_id)

    assert response.json()["text"] == "a"


def test_a_deleted_meal_does_not_come_back(client: TestClient, session: Session) -> None:
    meal_id = str(uuid.uuid4())
    put(client, meal(), meal_id)

    assert client.delete(f"/nutrition/meals/{meal_id}").status_code == 204
    response = put(client, meal(device_seq=5), meal_id)

    assert response.status_code == 410
    assert (count(session, Meal), count(session, DeletedMeal)) == (0, 1)


def test_deleting_an_unknown_id_also_leaves_the_mark(client: TestClient) -> None:
    """A exclusão pode chegar antes do envio que ficou pelo caminho."""
    meal_id = str(uuid.uuid4())

    assert client.delete(f"/nutrition/meals/{meal_id}").status_code == 204
    assert client.delete(f"/nutrition/meals/{meal_id}").status_code == 204
    assert put(client, meal(), meal_id).status_code == 410


def test_simultaneous_sends_create_one_meal(concurrent_engine: Engine) -> None:
    factory = sessionmaker(bind=concurrent_engine, expire_on_commit=False)
    meal_id, data = uuid.uuid4(), MealWrite(**meal())

    def send(_: int) -> bool:
        with factory() as session:
            return service.save(session, meal_id, data, today=date.fromisoformat(TODAY)).created

    with ThreadPoolExecutor(max_workers=8) as pool:
        created = list(pool.map(send, range(8)))

    assert created.count(True) == 1
    with factory() as session:
        assert count(session, Meal) == 1
