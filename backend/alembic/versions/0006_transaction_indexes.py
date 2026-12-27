"""transaction indexes

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-23 18:00:00

Medido com 40 mil lançamentos (EXPLAIN e tempos no PR):
- (date, created_at): a lista de Transações sai já ordenada, sem varrer nem ordenar a tabela.
- (import_id): desfazer uma importação, e a checagem da chave estrangeira ao apagar o ImportLog.
Não criados: (category_id, date), porque o de data já resolve o filtro; e nenhum para a busca por
texto, que procura no meio da palavra e não aproveita um índice comum.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0006"
down_revision: str | Sequence[str] | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index("ix_transactions_date_created", "transactions", ["date", "created_at"])
    op.create_index("ix_transactions_import_id", "transactions", ["import_id"])


def downgrade() -> None:
    op.drop_index("ix_transactions_import_id", table_name="transactions")
    op.drop_index("ix_transactions_date_created", table_name="transactions")
