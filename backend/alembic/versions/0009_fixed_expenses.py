"""fixed expenses

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-27 20:00:00

Gastos fixos (`fixed_expenses`), o que vale em cada vigência (`fixed_expense_versions`) e os meses
pagos (`fixed_expense_payments`).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0009"
down_revision: str | Sequence[str] | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "fixed_expenses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("category_id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["category_id"], ["categories.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "fixed_expense_versions",
        sa.Column("expense_id", sa.Uuid(), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("due_day", sa.Integer(), nullable=False),
        sa.CheckConstraint("amount > 0", name="ck_fixed_expense_versions_amount"),
        sa.CheckConstraint("due_day BETWEEN 1 AND 31", name="ck_fixed_expense_versions_due_day"),
        sa.ForeignKeyConstraint(["expense_id"], ["fixed_expenses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("expense_id", "starts_on"),
    )
    op.create_table(
        "fixed_expense_payments",
        sa.Column("expense_id", sa.Uuid(), nullable=False),
        sa.Column("month", sa.Date(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("transaction_id", sa.Uuid(), nullable=True),
        sa.CheckConstraint("amount > 0", name="ck_fixed_expense_payments_amount"),
        sa.ForeignKeyConstraint(["expense_id"], ["fixed_expenses.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("expense_id", "month"),
        sa.UniqueConstraint("transaction_id"),
    )


def downgrade() -> None:
    op.drop_table("fixed_expense_payments")
    op.drop_table("fixed_expense_versions")
    op.drop_table("fixed_expenses")
