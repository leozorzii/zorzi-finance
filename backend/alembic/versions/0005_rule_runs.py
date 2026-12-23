"""rule runs

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-23 17:00:00

Guarda cada vez que as regras foram reaplicadas ao histórico, para poder desfazer.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "rule_runs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "rule_run_changes",
        sa.Column("run_id", sa.Uuid(), nullable=False),
        sa.Column("transaction_id", sa.Uuid(), nullable=False),
        sa.Column("old_category_id", sa.Uuid(), nullable=True),
        sa.Column("new_category_id", sa.Uuid(), nullable=False),
        sa.Column("old_exclude_from_reports", sa.Boolean(), nullable=False),
        sa.Column("old_chosen_by_user", sa.Boolean(), nullable=True),
        sa.ForeignKeyConstraint(["run_id"], ["rule_runs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["old_category_id"], ["categories.id"]),
        sa.ForeignKeyConstraint(["new_category_id"], ["categories.id"]),
        sa.PrimaryKeyConstraint("run_id", "transaction_id"),
    )
    op.create_index("ix_rule_run_changes_transaction_id", "rule_run_changes", ["transaction_id"])


def downgrade() -> None:
    op.drop_index("ix_rule_run_changes_transaction_id", table_name="rule_run_changes")
    op.drop_table("rule_run_changes")
    op.drop_table("rule_runs")
