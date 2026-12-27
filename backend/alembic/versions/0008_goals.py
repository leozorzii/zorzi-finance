"""goals

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-27 18:00:00

Metas (`goals`) e os valores que cada uma teve ao longo do tempo (`goal_versions`).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0008"
down_revision: str | Sequence[str] | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "goals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("scope", sa.String(length=60), nullable=False),
        sa.Column("kind", sa.String(length=10), nullable=False),
        sa.Column("period", sa.String(length=5), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kind IN ('category', 'total', 'saving')", name="ck_goals_kind"),
        sa.CheckConstraint("period IN ('week', 'month')", name="ck_goals_period"),
        sa.CheckConstraint(
            "(kind = 'category') = (category_id IS NOT NULL)", name="ck_goals_category"
        ),
        sa.CheckConstraint("kind = 'category' OR period = 'month'", name="ck_goals_monthly"),
        sa.ForeignKeyConstraint(["category_id"], ["categories.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("scope"),
    )
    op.create_table(
        "goal_versions",
        sa.Column("goal_id", sa.Uuid(), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.CheckConstraint("amount > 0", name="ck_goal_versions_amount"),
        sa.ForeignKeyConstraint(["goal_id"], ["goals.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("goal_id", "starts_on"),
    )


def downgrade() -> None:
    op.drop_table("goal_versions")
    op.drop_table("goals")
