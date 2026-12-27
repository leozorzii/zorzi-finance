"""plan imports

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-27 23:45:00

Planos anuais importados (`plan_imports`) e as metas que cada um criou (`plan_import_goals`). Só cria
tabelas: descer mantém as metas e perde apenas o desfazer.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0012"
down_revision: str | Sequence[str] | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "plan_imports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "plan_import_goals",
        sa.Column("plan_import_id", sa.Uuid(), nullable=False),
        sa.Column("goal_id", sa.Uuid(), nullable=False),
        sa.Column("versions", sa.JSON(), nullable=False),
        sa.ForeignKeyConstraint(["goal_id"], ["goals.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["plan_import_id"], ["plan_imports.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("plan_import_id", "goal_id"),
    )


def downgrade() -> None:
    op.drop_table("plan_import_goals")
    op.drop_table("plan_imports")
