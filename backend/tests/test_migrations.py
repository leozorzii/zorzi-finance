"""Migrações de ponta a ponta: sobem com dados antigos, batem com os modelos e descem."""

import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, inspect, make_url, text

from alembic import command
from app.core.config import settings
from app.core.database import make_engine
from tests.conftest import TEST_DATABASE_URL

BACKEND = Path(__file__).resolve().parents[1]


@pytest.fixture
def config() -> Config:
    config = Config()  # sem o .ini: não mexe na configuração de log dos testes
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    return config


@pytest.fixture
def empty_db(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[Engine]:
    """Banco vazio próprio (no Postgres, criado e apagado só para o teste)."""
    if not TEST_DATABASE_URL:
        url = f"sqlite:///{(tmp_path / 'migrations.db').as_posix()}"
        monkeypatch.setattr(settings, "database_url", url)
        engine = make_engine(url)
        yield engine
        engine.dispose()
        return
    name = f"zorzi_test_{uuid.uuid4().hex[:8]}"
    admin = make_engine(TEST_DATABASE_URL).execution_options(isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f"CREATE DATABASE {name}"))
    url = make_url(TEST_DATABASE_URL).set(database=name).render_as_string(hide_password=False)
    monkeypatch.setattr(settings, "database_url", url)
    engine = make_engine(url)
    yield engine
    engine.dispose()
    with admin.connect() as connection:
        connection.execute(text(f"DROP DATABASE {name} WITH (FORCE)"))
    admin.dispose()


def insert_old_data(engine: Engine) -> None:
    """Uma linha de cada tabela, como estava na versão 0003."""
    ids = {k: uuid.uuid4().hex for k in ("account", "category", "rule", "mine", "tx")}
    now = "2026-11-30 12:00:00"
    with engine.begin() as c:
        c.execute(
            text(
                "INSERT INTO accounts (id, name, type, institution, created_at) "
                "VALUES (:id, 'Conta', 'checking', 'nubank', :now)"
            ),
            {"id": ids["account"], "now": now},
        )
        c.execute(
            text(
                "INSERT INTO categories (id, name, color, kind, created_at) "
                "VALUES (:id, 'Barbearia', 'tag-9', 'expense', :now)"
            ),
            {"id": ids["category"], "now": now},
        )
        for rule_id, name in ((ids["rule"], "Barbearia"), (ids["mine"], "Regra minha")):
            c.execute(
                text(
                    "INSERT INTO rules (id, name, priority, conditions, actions, is_active, "
                    "created_at) VALUES (:id, :name, 20, '[]', '{}', true, :now)"
                ),
                {"id": rule_id, "name": name, "now": now},
            )
        c.execute(
            text(
                "INSERT INTO transactions (id, account_id, category_id, description, bank_type, "
                "note, amount, date, effective_date, type, source, exclude_from_reports, "
                "dedup_hash, created_at) VALUES (:id, :account, :category, 'Farmácia  São João', "
                "'Compra no débito', 'remédio', -10.50, '2026-11-02', '2026-11-02', 'debit', "
                "'csv', false, 'h', :now)"
            ),
            {"id": ids["tx"], "account": ids["account"], "category": ids["category"], "now": now},
        )


def test_upgrade_keeps_old_data_and_fills_the_new_columns(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)

    command.upgrade(config, "head")

    with empty_db.connect() as c:
        row = c.execute(
            text(
                "SELECT t.search_text, t.category_chosen_by_user, t.amount, c.name "
                "FROM transactions t JOIN categories c ON c.id = t.category_id"
            )
        ).one()
        keys = dict(c.execute(text("SELECT name, seed_key FROM rules")).all())
    assert row.search_text == "FARMACIA SAO JOAO\nCOMPRA NO DEBITO\nREMEDIO"
    assert row.category_chosen_by_user is None  # não dá para saber quem escolheu
    assert (float(row.amount), row.name) == (-10.5, "Barbearia")  # nada foi recategorizado
    assert keys == {"Barbearia": "Barbearia", "Regra minha": None}


def test_models_and_migrations_agree(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "head")

    command.check(config)  # levanta erro se faltar migração para algum modelo


def test_downgrade_goes_all_the_way_back_with_data(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)
    command.upgrade(config, "head")

    command.downgrade(config, "0003")
    with empty_db.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM transactions")) == 1
        columns = {column["name"] for column in inspect(c).get_columns("transactions")}
    assert "search_text" not in columns

    command.downgrade(config, "base")
    assert set(inspect(empty_db).get_table_names()) <= {"alembic_version"}
