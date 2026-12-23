"""Remember customized default rules and support monthly queries and undo."""

import sqlalchemy as sa

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("customized_defaults", sa.Column("name", sa.String(100), primary_key=True))
    op.create_index("ix_transactions_date", "transactions", ["date"])
    op.create_index("ix_transactions_import_id", "transactions", ["import_id"])


def downgrade() -> None:
    op.drop_index("ix_transactions_import_id", table_name="transactions")
    op.drop_index("ix_transactions_date", table_name="transactions")
    op.drop_table("customized_defaults")
