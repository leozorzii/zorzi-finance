"""meal sync

Revision ID: 0017
Revises: 0016
Create Date: 2027-01-02 03:00:00

Conflito entre aparelhos nas refeições e nos favoritos (#153, spec 0104), e a maior sequência
confirmada de cada aparelho (#172). A `0016` fica como foi publicada; quem já a aplicou sobe por
aqui sem recriar o banco (#173).
"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0017"
down_revision: str | Sequence[str] | None = "0016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Refeições antigas não dizem quem as gravou: nenhum aparelho usa este id, então quem for mudá-las
# precisa partir da versão atual.
NO_DEVICE = uuid.UUID(int=0)

meals = sa.table(
    "meals",
    sa.column("id", sa.Uuid()),
    sa.column("revision", sa.Integer()),
    sa.column("version", sa.Integer()),
    sa.column("device_id", sa.Uuid()),
    sa.column("device_seq", sa.Integer()),
)


def _columns(table: str) -> set[str]:
    return {column["name"] for column in sa.inspect(op.get_bind()).get_columns(table)}


def upgrade() -> None:
    seqs = op.create_table(
        "meal_device_seqs",
        sa.Column("meal_id", sa.Uuid(), nullable=False),
        sa.Column("device_id", sa.Uuid(), nullable=False),
        sa.Column("device_seq", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["meal_id"], ["meals.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("meal_id", "device_id"),
    )
    # A branch de nutrição chegou a ter outra `0016`, já com `version` e `device_seq` na refeição.
    # Olhar as colunas faz os dois formatos chegarem ao mesmo lugar.
    if "revision" in _columns("meals"):
        op.add_column("meals", sa.Column("version", sa.Integer(), nullable=True))
        op.add_column("meals", sa.Column("device_id", sa.Uuid(), nullable=True))
        op.execute(meals.update().values(version=meals.c.revision, device_id=NO_DEVICE))
        with op.batch_alter_table("meals") as batch:
            batch.drop_constraint("ck_meals_revision", type_="check")
            batch.drop_column("revision")
            batch.alter_column("version", existing_type=sa.Integer(), nullable=False)
            batch.alter_column("device_id", existing_type=sa.Uuid(), nullable=False)
            batch.create_check_constraint("ck_meals_version", "version > 0")
    else:
        op.execute(
            seqs.insert().from_select(
                ["meal_id", "device_id", "device_seq"],
                sa.select(meals.c.id, meals.c.device_id, meals.c.device_seq),
            )
        )
        with op.batch_alter_table("meals") as batch:
            batch.drop_column("device_seq")
    if "version" not in _columns("meal_favorites"):
        op.add_column(
            "meal_favorites",
            sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
        )


def downgrade() -> None:
    op.drop_table("meal_device_seqs")
    with op.batch_alter_table("meal_favorites") as batch:
        batch.drop_column("version")
    op.add_column("meals", sa.Column("revision", sa.Integer(), nullable=True))
    op.execute(meals.update().values(revision=meals.c.version))
    with op.batch_alter_table("meals") as batch:
        batch.drop_constraint("ck_meals_version", type_="check")
        batch.drop_column("version")
        batch.drop_column("device_id")
        batch.alter_column("revision", existing_type=sa.Integer(), nullable=False)
        batch.create_check_constraint("ck_meals_revision", "revision > 0")
