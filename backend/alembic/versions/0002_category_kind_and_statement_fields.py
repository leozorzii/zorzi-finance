"""category kind and statement fields

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-30 14:00:00

Adiciona `categories.kind` e, em `transactions`, `bank_type`, `external_id` e `note`.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("categories") as batch:
        batch.add_column(
            sa.Column("kind", sa.String(length=20), nullable=False, server_default="expense")
        )
        batch.create_check_constraint(
            "ck_categories_kind",
            "kind IN ('expense', 'income', 'transfer', 'investment', 'pending')",
        )
    with op.batch_alter_table("transactions") as batch:
        batch.add_column(sa.Column("bank_type", sa.String(length=100), nullable=True))
        batch.add_column(sa.Column("external_id", sa.String(length=100), nullable=True))
        batch.add_column(sa.Column("note", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("transactions") as batch:
        batch.drop_column("note")
        batch.drop_column("external_id")
        batch.drop_column("bank_type")
    with op.batch_alter_table("categories") as batch:
        batch.drop_constraint("ck_categories_kind", type_="check")
        batch.drop_column("kind")
