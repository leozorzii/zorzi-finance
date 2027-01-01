"""trusted sessions

Revision ID: 0015
Revises: 0014
Create Date: 2027-01-01 22:00:00

Aparelho de confiança (spec 0110). As sessões abertas ficam como não confiáveis. Descer apaga a
coluna, e todas voltam aos prazos antigos.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0015"
down_revision: str | Sequence[str] | None = "0014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("sessions") as batch:
        batch.add_column(
            sa.Column("trusted", sa.Boolean(), nullable=False, server_default=sa.false())
        )


def downgrade() -> None:
    with op.batch_alter_table("sessions") as batch:
        batch.drop_column("trusted")
