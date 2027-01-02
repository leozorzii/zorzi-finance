"""nutrition

Revision ID: 0016
Revises: 0015
Create Date: 2027-01-01 23:00:00

Módulo de nutrição (spec 0104). Só cria tabelas: finanças e treinos não mudam. Descer apaga as
refeições e os favoritos.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0016"
down_revision: str | Sequence[str] | None = "0015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "meals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("eaten_at", sa.Time(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("kcal", sa.Integer(), nullable=True),
        sa.Column("protein_g", sa.Numeric(precision=5, scale=1), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("device_id", sa.Uuid(), nullable=False),
        sa.Column("device_seq", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("kcal BETWEEN 0 AND 10000", name="ck_meals_kcal"),
        sa.CheckConstraint("protein_g BETWEEN 0 AND 500", name="ck_meals_protein"),
        sa.CheckConstraint("version > 0", name="ck_meals_version"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_meals_day", "meals", ["day"])
    op.create_table(
        "meal_favorites",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("text_key", sa.Text(), nullable=False),
        sa.Column("kcal", sa.Integer(), nullable=True),
        sa.Column("protein_g", sa.Numeric(precision=5, scale=1), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.CheckConstraint("kcal BETWEEN 0 AND 10000", name="ck_meal_favorites_kcal"),
        sa.CheckConstraint("protein_g BETWEEN 0 AND 500", name="ck_meal_favorites_protein"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("text_key"),
    )
    op.create_table(
        "deleted_meals",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("deleted_meals")
    op.drop_table("meal_favorites")
    op.drop_index("ix_meals_day", table_name="meals")
    op.drop_table("meals")
