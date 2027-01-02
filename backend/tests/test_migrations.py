"""Migrações de ponta a ponta: sobem com dados antigos, batem com os modelos e descem."""

import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from alembic.config import Config
from sqlalchemy import Engine, inspect, make_url, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from alembic import command
from app.core.config import settings
from app.core.database import make_engine
from app.models import Meal, MealFavorite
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


def test_investments_migration_goes_down_and_up_with_data(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "head")
    investment_id = uuid.uuid4().hex
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO investments (id, name, cdi_percent, created_at) "
                "VALUES (:id, 'Reserva', 100, '2026-12-01 10:00:00')"
            ),
            {"id": investment_id},
        )
        c.execute(
            text(
                "INSERT INTO investment_movements (id, investment_id, kind, date, amount, "
                "closes_all, created_at) VALUES (:id, :box, 'contribution', '2026-12-01', 10, "
                "false, '2026-12-01 10:00:00')"
            ),
            {"id": uuid.uuid4().hex, "box": investment_id},
        )

    command.downgrade(config, "0009")
    assert "investments" not in inspect(empty_db).get_table_names()
    command.upgrade(config, "head")
    assert "cdi_rates" in inspect(empty_db).get_table_names()


def assert_constraints_and_indexes_survived(engine: Engine) -> None:
    """Mudar o tipo de uma coluna no SQLite recria a tabela: nada pode se perder no caminho."""
    inspector = inspect(engine)
    checks = {c["name"] for c in inspector.get_check_constraints("transactions")}
    indexes = {i["name"] for i in inspector.get_indexes("transactions")}
    uniques = {u["name"] for u in inspector.get_unique_constraints("transactions")}
    assert checks >= {"ck_transactions_type", "ck_transactions_source", "ck_transactions_sign"}
    assert indexes >= {
        "ix_transactions_account_date",
        "ix_transactions_date_created",
        "ix_transactions_import_id",
        "ix_transactions_effective_date",
        "ix_transactions_transfer_pair_id",
    }
    assert "uq_transactions_account_dedup" in uniques
    assert len(inspector.get_foreign_keys("transactions")) == 3
    with pytest.raises(IntegrityError), engine.begin() as c:
        c.execute(text("UPDATE transactions SET amount = 10"))  # saída com valor positivo


def column_lengths(engine: Engine) -> dict[str, int | None]:
    columns = inspect(engine).get_columns("transactions")
    return {
        c["name"]: getattr(c["type"], "length", None)
        for c in columns
        if c["name"] in ("description", "bank_type", "external_id")
    }


def test_bank_text_columns_are_widened_and_narrowed_back(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)

    command.upgrade(config, "head")

    assert column_lengths(empty_db) == {"description": None, "bank_type": None, "external_id": None}
    assert_constraints_and_indexes_survived(empty_db)

    command.downgrade(config, "0006")

    assert column_lengths(empty_db) == {"description": 500, "bank_type": 100, "external_id": 100}
    assert_constraints_and_indexes_survived(empty_db)
    with empty_db.connect() as c:
        assert c.scalar(text("SELECT description FROM transactions")) == "Farmácia  São João"


def test_downgrade_refuses_to_cut_long_bank_texts(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)
    command.upgrade(config, "0007")
    long_text = "x" * 501
    with empty_db.begin() as c:
        c.execute(text("UPDATE transactions SET description = :text"), {"text": long_text})

    with pytest.raises(RuntimeError, match="description"):
        command.downgrade(config, "0006")

    with empty_db.connect() as c:
        assert c.scalar(text("SELECT description FROM transactions")) == long_text
        assert c.scalar(text("SELECT version_num FROM alembic_version")) == "0007"


def test_undo_history_survives_the_table_being_recreated(empty_db: Engine, config: Config) -> None:
    """O SQLite recria `transactions`; com as chaves ligadas, o CASCADE apagaria o histórico."""
    command.upgrade(config, "0003")
    insert_old_data(empty_db)
    command.upgrade(config, "0006")
    with empty_db.begin() as c:
        run_id = uuid.uuid4().hex
        c.execute(
            text("INSERT INTO rule_runs (id, created_at) VALUES (:id, '2026-12-01 10:00:00')"),
            {"id": run_id},
        )
        c.execute(
            text(
                "INSERT INTO rule_run_changes (run_id, transaction_id, new_category_id, "
                "old_exclude_from_reports) SELECT :run, id, category_id, false FROM transactions"
            ),
            {"run": run_id},
        )

    for move, revision in ((command.upgrade, "head"), (command.downgrade, "0006")):
        move(config, revision)
        with empty_db.connect() as c:
            assert c.scalar(text("SELECT count(*) FROM rule_run_changes")) == 1, revision


def test_goals_migration_goes_down_and_up_with_data(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "head")
    goal_id = uuid.uuid4().hex
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO goals (id, scope, kind, period, created_at) "
                "VALUES (:id, 'total:month:', 'total', 'month', '2026-12-01 10:00:00')"
            ),
            {"id": goal_id},
        )
        c.execute(
            text(
                "INSERT INTO goal_versions (goal_id, starts_on, amount) "
                "VALUES (:id, '2026-12-01', 10)"
            ),
            {"id": goal_id},
        )

    command.downgrade(config, "0007")
    assert "goals" not in inspect(empty_db).get_table_names()
    command.upgrade(config, "head")
    assert "goal_versions" in inspect(empty_db).get_table_names()


def test_fixed_expenses_migration_goes_down_and_up_with_data(
    empty_db: Engine, config: Config
) -> None:
    command.upgrade(config, "head")
    expense_id, category_id = uuid.uuid4().hex, uuid.uuid4().hex
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO categories (id, name, color, kind, created_at) "
                "VALUES (:id, 'Saúde', 'tag-1', 'expense', '2026-12-01 10:00:00')"
            ),
            {"id": category_id},
        )
        c.execute(
            text(
                "INSERT INTO fixed_expenses (id, name, category_id, created_at) "
                "VALUES (:id, 'Academia', :category, '2026-12-01 10:00:00')"
            ),
            {"id": expense_id, "category": category_id},
        )
        c.execute(
            text(
                "INSERT INTO fixed_expense_payments (expense_id, month, paid_on, amount) "
                "VALUES (:id, '2026-12-01', '2026-12-10', 10)"
            ),
            {"id": expense_id},
        )

    command.downgrade(config, "0008")
    assert "fixed_expenses" not in inspect(empty_db).get_table_names()
    command.upgrade(config, "head")
    assert "fixed_expense_payments" in inspect(empty_db).get_table_names()


def test_auth_migration_goes_down_and_up_with_data(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "head")
    user_id = uuid.uuid4().hex
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO users (id, name, password_hash, singleton, created_at) "
                "VALUES (:id, 'dona', 'x', 1, '2026-12-01 10:00:00')"
            ),
            {"id": user_id},
        )
        c.execute(
            text(
                "INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at) "
                "VALUES (:id, :user, 'h', '2026-12-01 10:00:00', '2026-12-01 10:00:00')"
            ),
            {"id": uuid.uuid4().hex, "user": user_id},
        )
        c.execute(
            text(
                "INSERT INTO login_attempts (id, ip, attempted_at) "
                "VALUES (:id, '127.0.0.1', '2026-12-01 10:00:00')"
            ),
            {"id": uuid.uuid4().hex},
        )

    for singleton in (1, 2):  # o banco recusa um segundo usuário, com qualquer valor
        with pytest.raises(IntegrityError), empty_db.begin() as c:
            c.execute(
                text(
                    "INSERT INTO users (id, name, password_hash, singleton, created_at) "
                    "VALUES (:id, 'outra', 'x', :singleton, '2026-12-01 10:00:00')"
                ),
                {"id": uuid.uuid4().hex, "singleton": singleton},
            )

    command.downgrade(config, "0010")
    tables = set(inspect(empty_db).get_table_names())
    assert not tables & {"users", "sessions", "login_attempts"}
    command.upgrade(config, "head")
    assert {"users", "sessions", "login_attempts"} <= set(inspect(empty_db).get_table_names())


def test_trusted_sessions_migration_keeps_the_open_sessions(
    empty_db: Engine, config: Config
) -> None:
    command.upgrade(config, "0014")
    user_id = uuid.uuid4().hex
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO users (id, name, password_hash, singleton, created_at) "
                "VALUES (:id, 'dona', 'x', 1, '2026-12-01 10:00:00')"
            ),
            {"id": user_id},
        )
        c.execute(
            text(
                "INSERT INTO sessions (id, user_id, token_hash, created_at, last_used_at) "
                "VALUES (:id, :user, 'h', '2026-12-01 10:00:00', '2026-12-01 10:00:00')"
            ),
            {"id": uuid.uuid4().hex, "user": user_id},
        )

    def sessions(columns: str) -> list:
        with empty_db.connect() as c:
            return [tuple(row) for row in c.execute(text(f"SELECT {columns} FROM sessions"))]

    command.upgrade(config, "head")
    assert sessions("token_hash, trusted") == [("h", False)]
    command.downgrade(config, "0014")
    assert sessions("token_hash") == [("h",)]


def test_plan_imports_migration_keeps_the_goals_when_it_goes_down(
    empty_db: Engine, config: Config
) -> None:
    command.upgrade(config, "head")
    goal_id, plan_id = uuid.uuid4().hex, uuid.uuid4().hex
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO goals (id, scope, kind, period, created_at) "
                "VALUES (:id, 'saving:month:', 'saving', 'month', '2026-12-01 10:00:00')"
            ),
            {"id": goal_id},
        )
        c.execute(
            text(
                "INSERT INTO goal_versions (goal_id, starts_on, amount) "
                "VALUES (:id, '2027-01-01', 10)"
            ),
            {"id": goal_id},
        )
        c.execute(
            text(
                "INSERT INTO plan_imports (id, filename, year, created_at) "
                "VALUES (:id, 'plano.xlsx', 2027, '2026-12-01 10:00:00')"
            ),
            {"id": plan_id},
        )
        c.execute(
            text(
                "INSERT INTO plan_import_goals (plan_import_id, goal_id, versions) "
                "VALUES (:plan, :goal, '[]')"
            ),
            {"plan": plan_id, "goal": goal_id},
        )

    command.downgrade(config, "0011")
    assert not {"plan_imports", "plan_import_goals"} & set(inspect(empty_db).get_table_names())
    with empty_db.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM goals")) == 1
        assert c.scalar(text("SELECT count(*) FROM goal_versions")) == 1
    command.upgrade(config, "head")
    assert "plan_import_goals" in inspect(empty_db).get_table_names()


def test_category_keys_migration_recognizes_the_defaults(empty_db: Engine, config: Config) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)
    command.upgrade(config, "0012")
    insert = text(
        "INSERT INTO categories (id, name, kind, created_at) "
        "VALUES (:id, :name, 'expense', '2026-12-01 10:00:00')"
    )
    with empty_db.begin() as c:
        c.execute(insert, {"id": uuid.uuid4().hex, "name": "Saúde"})
    transactions = text("SELECT id, category_id FROM transactions ORDER BY id")
    with empty_db.connect() as c:
        before = c.execute(transactions).all()

    command.upgrade(config, "head")

    with empty_db.connect() as c:
        keys = c.execute(
            text("SELECT name_key, seed_key FROM categories WHERE name = 'Saúde'")
        ).one()
        assert tuple(keys) == ("SAUDE", "Saúde")
        missing = "SELECT count(*) FROM categories WHERE name_key IS NULL"
        assert c.scalar(text(missing)) == 0
        assert c.execute(transactions).all() == before
    with pytest.raises(IntegrityError), empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO categories (id, name, name_key, kind, created_at) "
                "VALUES (:id, 'saude', 'SAUDE', 'expense', '2026-12-01 10:00:00')"
            ),
            {"id": uuid.uuid4().hex},
        )

    command.downgrade(config, "0012")

    columns = {column["name"] for column in inspect(empty_db).get_columns("categories")}
    assert not columns & {"name_key", "seed_key"}
    with empty_db.connect() as c:
        assert c.execute(transactions).all() == before
    command.upgrade(config, "head")
    command.check(config)


WORKOUT_TABLES = {
    "exercises",
    "workout_templates",
    "workout_template_exercises",
    "workout_schedule",
    "workouts",
    "workout_sets",
    "deleted_workouts",
}


def test_workouts_migration_goes_down_and_up_without_touching_finances(
    empty_db: Engine, config: Config
) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)
    command.upgrade(config, "head")
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO workouts (id, kind, title, day, created_at, duration_minutes, "
                "version, device_id, device_seq) VALUES (:id, 'activity', 'Corrida', "
                "'2027-01-05', '2027-01-05 10:00:00', 30, 1, :device, 1)"
            ),
            {"id": uuid.uuid4().hex, "device": uuid.uuid4().hex},
        )

    # O banco recusa atividade sem duração, mesmo que o serviço falhe.
    with pytest.raises(IntegrityError), empty_db.begin() as c:
        c.execute(text("UPDATE workouts SET duration_minutes = NULL"))

    command.downgrade(config, "0013")
    assert not WORKOUT_TABLES & set(inspect(empty_db).get_table_names())
    with empty_db.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM transactions")) == 1
    command.upgrade(config, "head")
    assert WORKOUT_TABLES <= set(inspect(empty_db).get_table_names())


MEAL_TABLES = {"meals", "meal_favorites", "deleted_meals", "meal_device_seqs"}


def test_nutrition_migration_goes_down_and_up_without_touching_other_data(
    empty_db: Engine, config: Config
) -> None:
    command.upgrade(config, "0003")
    insert_old_data(empty_db)
    command.upgrade(config, "0015")
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO workouts (id, kind, title, day, created_at, duration_minutes, "
                "version, device_id, device_seq) VALUES (:id, 'activity', 'Corrida', "
                "'2027-01-05', '2027-01-05 10:00:00', 30, 1, :device, 1)"
            ),
            {"id": uuid.uuid4().hex, "device": uuid.uuid4().hex},
        )
    command.upgrade(config, "head")
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO meals (id, day, eaten_at, text, kcal, protein_g, version, "
                "device_id, created_at) VALUES (:id, '2027-01-05', '12:40:00', "
                "'arroz', 0, 0, 1, "
                ":device, '2027-01-05 10:00:00')"
            ),
            {"id": uuid.uuid4().hex, "device": uuid.uuid4().hex},
        )

    # O banco recusa valores fora da faixa, mesmo que a API falhe.
    for bad in ("kcal = -1", "kcal = 10001", "protein_g = 500.1", "version = 0"):
        with pytest.raises(IntegrityError), empty_db.begin() as c:
            c.execute(text(f"UPDATE meals SET {bad}"))

    command.downgrade(config, "0015")
    assert not MEAL_TABLES & set(inspect(empty_db).get_table_names())
    with empty_db.connect() as c:
        assert c.scalar(text("SELECT count(*) FROM transactions")) == 1
        assert c.scalar(text("SELECT count(*) FROM workouts")) == 1
    command.upgrade(config, "head")
    assert MEAL_TABLES <= set(inspect(empty_db).get_table_names())
    command.check(config)


def test_a_database_from_the_first_nutrition_preview_is_brought_up_to_date(
    empty_db: Engine, config: Config
) -> None:
    """#173: quem aplicou a primeira `0016` tem refeições e favoritos no formato antigo."""
    command.upgrade(config, "0016")
    with empty_db.begin() as c:
        c.execute(
            text(
                "INSERT INTO meals (id, day, eaten_at, text, revision, created_at) "
                "VALUES (:id, '2027-01-05', '12:40:00', 'arroz', 3, '2027-01-05 10:00:00')"
            ),
            {"id": uuid.uuid4().hex},
        )
        c.execute(
            text("INSERT INTO meal_favorites (id, text, text_key) VALUES (:id, 'Aveia', 'AVEIA')"),
            {"id": uuid.uuid4().hex},
        )

    command.upgrade(config, "head")

    with Session(empty_db) as session:
        assert session.scalars(select(Meal)).one().version == 3
        assert session.scalars(select(MealFavorite)).one().version == 1
    with pytest.raises(IntegrityError), empty_db.begin() as c:
        c.execute(text("UPDATE meals SET kcal = -1"))
    command.check(config)
    command.downgrade(config, "0016")
    with empty_db.connect() as c:
        assert c.scalar(text("SELECT revision FROM meals")) == 3
