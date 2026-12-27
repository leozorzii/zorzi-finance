"""investments

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-27 23:00:00

Caixinhas (`investments`), seus aportes e resgates (`investment_movements`) e o cache das taxas do
CDI (`cdi_rates`, `cdi_coverage`).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0010"
down_revision: str | Sequence[str] | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "investments",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("cdi_percent", sa.Numeric(precision=6, scale=2), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("cdi_percent > 0", name="ck_investments_cdi_percent"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "investment_movements",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("investment_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.String(length=12), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("closes_all", sa.Boolean(), nullable=False),
        sa.Column("transaction_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "kind IN ('contribution', 'redemption')", name="ck_investment_movements_kind"
        ),
        sa.CheckConstraint("amount > 0", name="ck_investment_movements_amount"),
        sa.ForeignKeyConstraint(["investment_id"], ["investments.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["transaction_id"], ["transactions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("transaction_id"),
    )
    op.create_index(
        "ix_investment_movements_investment_id", "investment_movements", ["investment_id"]
    )
    op.create_table(
        "cdi_rates",
        sa.Column("series", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("value", sa.Numeric(precision=12, scale=8), nullable=False),
        sa.PrimaryKeyConstraint("series", "date"),
    )
    op.create_table(
        "cdi_coverage",
        sa.Column("series", sa.Integer(), autoincrement=False, nullable=False),
        sa.Column("covered_from", sa.Date(), nullable=False),
        sa.PrimaryKeyConstraint("series"),
    )


def downgrade() -> None:
    op.drop_table("cdi_coverage")
    op.drop_table("cdi_rates")
    op.drop_index("ix_investment_movements_investment_id", table_name="investment_movements")
    op.drop_table("investment_movements")
    op.drop_table("investments")
