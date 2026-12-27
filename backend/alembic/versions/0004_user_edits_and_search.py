"""user edits and search text

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-23 16:00:00

- `categories.seed_signature`: o seed reconhece categorias editadas pelo usuário.
- `rules.seed_key`, `priority_edited`, `deleted_at`: renomear, reordenar e excluir uma regra padrão
  sobrevive à próxima inicialização.
- `transactions.search_text`: busca sem acento e sem caixa, igual em SQLite e Postgres.
- `transactions.category_chosen_by_user`: separa o que o usuário escolheu do que as regras deram.
  Fica NULL nos lançamentos antigos: não há como saber.

Nenhuma categoria de lançamento é alterada aqui.
"""

import unicodedata
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0004"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

KNOWN_PEOPLE_RULE = "Pessoas conhecidas (a confirmar)"
# Regras padrão que existiam até aqui. Antes desta versão não havia tela nem endpoint para criar
# regras, então uma regra com um destes nomes veio do seed.
DEFAULT_RULE_NAMES = (
    "Investimentos (aplicação e resgate)",
    "Boleto ao Banco Inter (fatura do cartão)",
    "Apps de transporte",
    "Delivery",
    "Barbearia",
    "Assinaturas",
    "Alimentação",
    "Saúde",
    "Educação",
    "Lazer",
    "Compras online",
    "Pix para pessoas",
    KNOWN_PEOPLE_RULE,
)


def _normalize(value: str) -> str:
    """Cópia de `app.services.text.normalize_text`: a migração não pode mudar se o app mudar."""
    decomposed = unicodedata.normalize("NFKD", value)
    return " ".join("".join(c for c in decomposed if not unicodedata.combining(c)).upper().split())


def upgrade() -> None:
    op.add_column("categories", sa.Column("seed_signature", sa.String(length=64), nullable=True))
    op.add_column("rules", sa.Column("seed_key", sa.String(length=100), nullable=True))
    op.add_column(
        "rules",
        sa.Column("priority_edited", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column("rules", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "transactions", sa.Column("search_text", sa.Text(), nullable=False, server_default="")
    )
    op.add_column("transactions", sa.Column("category_chosen_by_user", sa.Boolean(), nullable=True))

    _fill_seed_keys()
    _fill_search_text()

    with op.batch_alter_table("rules") as batch:
        batch.create_unique_constraint("uq_rules_seed_key", ["seed_key"])


def _fill_seed_keys() -> None:
    rules = sa.table(
        "rules",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("is_active", sa.Boolean()),
        sa.column("seed_key", sa.String()),
        sa.column("seed_signature", sa.String()),
        sa.column("created_at", sa.DateTime(timezone=True)),
    )
    connection = op.get_bind()
    for name in DEFAULT_RULE_NAMES:
        # A mais antiga com esse nome: `seed_key` é único.
        rule_id = connection.scalar(
            sa.select(rules.c.id).where(rules.c.name == name).order_by(rules.c.created_at).limit(1)
        )
        if rule_id is not None:
            connection.execute(rules.update().where(rules.c.id == rule_id).values(seed_key=name))
    # Lista de pessoas vazia: quem desativou a regra foi o seed (sem assinatura = pode reativar).
    connection.execute(
        rules.update()
        .where(rules.c.seed_key == KNOWN_PEOPLE_RULE, rules.c.is_active.is_(False))
        .values(seed_signature=None)
    )


def _fill_search_text() -> None:
    transactions = sa.table(
        "transactions",
        sa.column("id", sa.Uuid()),
        sa.column("description", sa.String()),
        sa.column("bank_type", sa.String()),
        sa.column("note", sa.Text()),
        sa.column("search_text", sa.Text()),
    )
    connection = op.get_bind()
    columns = (transactions.c.description, transactions.c.bank_type, transactions.c.note)
    rows = connection.execute(sa.select(transactions.c.id, *columns)).all()
    if rows:
        connection.execute(
            transactions.update()
            .where(transactions.c.id == sa.bindparam("row_id"))
            .values(search_text=sa.bindparam("text")),
            [
                {"row_id": row_id, "text": "\n".join(_normalize(f) for f in fields if f)}
                for row_id, *fields in rows
            ],
        )


def downgrade() -> None:
    with op.batch_alter_table("rules") as batch:
        batch.drop_constraint("uq_rules_seed_key", type_="unique")
    # DROP COLUMN direto (sem recriar a tabela): assim o SQLite mantém os CHECKs das tabelas.
    op.drop_column("transactions", "category_chosen_by_user")
    op.drop_column("transactions", "search_text")
    op.drop_column("rules", "deleted_at")
    op.drop_column("rules", "priority_edited")
    op.drop_column("rules", "seed_key")
    op.drop_column("categories", "seed_signature")
