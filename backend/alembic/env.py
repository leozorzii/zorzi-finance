"""Ambiente do Alembic: usa a URL e os modelos do próprio app (nada de URL duplicada no .ini)."""

from logging.config import fileConfig

import app.models  # noqa: F401  (registra as tabelas em Base.metadata)
from alembic import context
from app.core.config import settings
from app.core.database import Base, make_engine

config = context.config

if config.config_file_name is not None:
    # Sem isto, rodar o Alembic dentro de outro processo (testes) calaria os logs do app.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def run_migrations_offline() -> None:
    """Gera o SQL sem conectar ao banco (alembic upgrade --sql)."""
    context.configure(
        url=settings.database_url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Aplica as migrações direto no banco configurado."""
    connectable = make_engine(settings.database_url)
    is_sqlite = connectable.dialect.name == "sqlite"
    with connectable.connect() as connection:
        if is_sqlite:
            # O modo batch apaga e recria a tabela; com as chaves estrangeiras ligadas, apagar uma
            # tabela que tem lançamentos apontando para ela falha. Conferimos tudo no fim.
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            connection.commit()
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            # SQLite não faz ALTER TABLE completo; o modo batch recria a tabela quando preciso.
            render_as_batch=True,
        )
        with context.begin_transaction():
            context.run_migrations()
            if is_sqlite and connection.exec_driver_sql("PRAGMA foreign_key_check").first():
                raise RuntimeError("A migração deixou chaves estrangeiras quebradas.")
    connectable.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
