"""unbounded bank texts

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-27 12:00:00

`transactions.description`, `bank_type` e `external_id` guardam o que o banco mandou, sem cortar.
Com VARCHAR(n) o SQLite aceitava textos maiores, mas o Postgres recusava a importação inteira.
As três viram TEXT. `search_text` já era TEXT e `dedup_hash` tem sempre 64 caracteres.

No SQLite o modo batch recria a tabela; os CHECKs têm nome, então são copiados junto.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# coluna: (tamanho antigo, aceita nulo)
COLUMNS = {
    "description": (500, False),
    "bank_type": (100, True),
    "external_id": (100, True),
}


def upgrade() -> None:
    with op.batch_alter_table("transactions") as batch:
        for name, (length, nullable) in COLUMNS.items():
            batch.alter_column(
                name,
                existing_type=sa.String(length=length),
                type_=sa.Text(),
                existing_nullable=nullable,
            )


def downgrade() -> None:
    _refuse_if_a_text_would_be_cut()
    with op.batch_alter_table("transactions") as batch:
        for name, (length, nullable) in COLUMNS.items():
            batch.alter_column(
                name,
                existing_type=sa.Text(),
                type_=sa.String(length=length),
                existing_nullable=nullable,
            )


def _refuse_if_a_text_would_be_cut() -> None:
    """O dado do banco é intocável: se não cabe no tamanho antigo, não se volta a versão."""
    transactions = sa.table("transactions", *(sa.column(name, sa.Text()) for name in COLUMNS))
    for name, (length, _nullable) in COLUMNS.items():
        too_long = sa.func.length(transactions.c[name]) > length
        count = op.get_bind().scalar(
            sa.select(sa.func.count()).select_from(transactions).where(too_long)
        )
        if count:
            raise RuntimeError(
                f"Downgrade cancelado: {count} lançamento(s) têm {name} com mais de {length} "
                "caracteres e seriam cortados."
            )
