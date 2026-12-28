"""category keys

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-27 23:55:00

- `categories.seed_key`: reconhece a categoria padrão mesmo renomeada. Até aqui não havia como
  renomear, então uma categoria com um nome padrão veio do seed.
- `categories.name_key`: nome sem acento e sem caixa, único.

Nenhum lançamento, regra ou meta muda.
"""

import unicodedata
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0013"
down_revision: str | Sequence[str] | None = "0012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Categorias padrão que existiam até aqui (cópia: a migração não muda se o seed mudar).
DEFAULT_NAMES = frozenset(
    {
        "Transporte por app",
        "Delivery",
        "Alimentação",
        "Saúde",
        "Educação",
        "Lazer",
        "Barbearia",
        "Assinaturas",
        "Compras online",
        "Pix para pessoas",
        "Outros",
        "Renda",
        "Transferência interna",
        "Repasse",
        "Investimento",
        "A confirmar",
    }
)


def _normalize(value: str) -> str:
    """Cópia de `app.services.text.normalize_text`."""
    decomposed = unicodedata.normalize("NFKD", value)
    return " ".join("".join(c for c in decomposed if not unicodedata.combining(c)).upper().split())


def upgrade() -> None:
    # Colunas opcionais e índices à parte: assim o SQLite não precisa recriar a tabela.
    op.add_column("categories", sa.Column("name_key", sa.Text(), nullable=True))
    op.add_column("categories", sa.Column("seed_key", sa.String(length=100), nullable=True))
    _fill_keys()
    op.create_index("ix_categories_seed_key", "categories", ["seed_key"], unique=True)
    op.create_index("ix_categories_name_key", "categories", ["name_key"], unique=True)


def _fill_keys() -> None:
    categories = sa.table(
        "categories",
        sa.column("id", sa.Uuid()),
        sa.column("name", sa.String()),
        sa.column("name_key", sa.Text()),
        sa.column("seed_key", sa.String()),
    )
    connection = op.get_bind()
    rows = connection.execute(sa.select(categories.c.id, categories.c.name)).all()
    # Primeiro as padrão: se um banco mexido à mão tiver dois nomes iguais, a padrão fica com a chave.
    used: set[str] = set()
    for category_id, name in sorted(rows, key=lambda row: row.name not in DEFAULT_NAMES):
        key = _normalize(name)
        connection.execute(
            categories.update()
            .where(categories.c.id == category_id)
            .values(
                name_key=None if key in used else key,
                seed_key=name if name in DEFAULT_NAMES else None,
            )
        )
        used.add(key)


def downgrade() -> None:
    op.drop_index("ix_categories_name_key", table_name="categories")
    op.drop_index("ix_categories_seed_key", table_name="categories")
    # DROP COLUMN direto (sem recriar a tabela): assim o SQLite mantém o CHECK de `kind`.
    op.drop_column("categories", "seed_key")
    op.drop_column("categories", "name_key")
