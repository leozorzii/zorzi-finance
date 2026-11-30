"""rule seed signature

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-30 18:00:00

Adiciona `rules.seed_signature`: permite ao seed reconhecer regras padrão editadas pelo usuário.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("rules") as batch:
        batch.add_column(sa.Column("seed_signature", sa.String(length=64), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("rules") as batch:
        batch.drop_column("seed_signature")
