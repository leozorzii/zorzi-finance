"""Reaplicar regras ao mesmo tempo que outra gravação (#95)."""

import threading

import pytest
from sqlalchemy import Engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.models import Account, Category, Rule, RuleRun, Transaction
from app.routers.transactions import update_category
from app.schemas.rule_run import RuleChangeChoice
from app.schemas.transaction import TransactionCategoryUpdate
from app.seed import seed_defaults
from app.services import importing, rule_runs

CSV = b'date,title,amount\n2026-03-05,Loja Inventada,"7,97"\n'


@pytest.fixture
def make_session(concurrent_engine: Engine) -> sessionmaker[Session]:
    return sessionmaker(bind=concurrent_engine, expire_on_commit=False)


@pytest.fixture
def ids(make_session: sessionmaker[Session]) -> dict:
    """Um lançamento em "Outros" e, depois dele, uma regra que o manda para "Lazer"."""
    with make_session() as session:
        seed_defaults(session)
        card = Account(
            name="Cartão", type="credit_card", institution="nubank", closing_day=3, due_day=10
        )
        session.add(card)
        session.commit()
        importing.confirm_import(session, card, "a.csv", CSV, {})
        names = {c.name: c.id for c in session.scalars(select(Category))}
        session.add(
            Rule(
                name="Loja",
                priority=1,
                conditions=[{"field": "description", "op": "contains", "value": "INVENTADA"}],
                actions={"set_category": str(names["Lazer"])},
            )
        )
        session.commit()
        return {"transaction": session.scalars(select(Transaction.id)).one(), **names}


def choices(make_session: sessionmaker[Session]) -> list[RuleChangeChoice]:
    with make_session() as session:
        return [
            RuleChangeChoice(
                transaction_id=c.transaction_id,
                from_category_id=c.from_category_id,
                to_category_id=c.to_category_id,
            )
            for c in rule_runs.preview_run(session).changes
        ]


def in_thread(work) -> tuple[threading.Thread, list]:
    outcome: list = []

    def run() -> None:
        try:
            outcome.append(work())
        except Exception as error:  # o teste confere o que veio
            outcome.append(error)

    thread = threading.Thread(target=run)
    thread.start()
    return thread, outcome


# "Outros" é a categoria que o lançamento já tinha: escolhê-la de novo também é uma escolha.
@pytest.mark.parametrize("manual", ["Saúde", "Outros"])
def test_a_manual_choice_made_during_a_run_is_not_overwritten(
    make_session: sessionmaker[Session], ids: dict, monkeypatch: pytest.MonkeyPatch, manual: str
) -> None:
    chosen = choices(make_session)
    original = rule_runs.preview_run
    threads: list = []

    def choose_by_hand() -> None:
        with make_session() as session:
            update_category(
                ids["transaction"], TransactionCategoryUpdate(category_id=ids[manual]), session
            )

    def preview_then_let_the_user_click(session: Session):
        preview = original(session)
        thread, _outcome = in_thread(choose_by_hand)
        thread.join(timeout=1)  # só termina aqui se nada o segurar
        threads.append(thread)
        return preview

    monkeypatch.setattr(rule_runs, "preview_run", preview_then_let_the_user_click)
    with make_session() as session:
        rule_runs.apply_run(session, chosen)
    threads[0].join(timeout=10)

    with make_session() as session:
        saved = session.get_one(Transaction, ids["transaction"])
        assert saved.category_id == ids[manual]
        assert saved.category_chosen_by_user is True


def test_two_simultaneous_undos_give_one_result_and_one_not_found(
    make_session: sessionmaker[Session], ids: dict, monkeypatch: pytest.MonkeyPatch
) -> None:
    with make_session() as session:
        run_id = rule_runs.apply_run(session, choices(make_session)).id

    original = rule_runs._newest_overlapping_run
    both_inside = threading.Barrier(2)

    def wait_for_the_other(session: Session, run: RuleRun):
        try:
            both_inside.wait(timeout=1)  # com a trava, o segundo não chega aqui
        except threading.BrokenBarrierError:
            pass
        return original(session, run)

    monkeypatch.setattr(rule_runs, "_newest_overlapping_run", wait_for_the_other)

    def undo():
        with make_session() as session:
            return rule_runs.undo_run(session, run_id)

    runs = [in_thread(undo) for _ in range(2)]
    for thread, _outcome in runs:
        thread.join(timeout=15)
    results = [outcome[0] for _thread, outcome in runs]

    assert sorted(type(r).__name__ for r in results) == ["LookupError", "RuleRunUndoRead"], results
    with make_session() as session:
        assert session.get_one(Transaction, ids["transaction"]).category_id == ids["Outros"]
