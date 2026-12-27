import uuid
from datetime import UTC, datetime
from datetime import date as Date_  # noqa: N812  (evita conflito com o campo `date` da classe)
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    event,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.import_log import ImportLog
from app.services.text import build_search_text


class Transaction(Base):
    """Lançamento. Convenção de sinal: amount < 0 é saída (debit), amount > 0 é entrada (credit)."""

    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("account_id", "dedup_hash", name="uq_transactions_account_dedup"),
        CheckConstraint("type IN ('debit', 'credit')", name="ck_transactions_type"),
        CheckConstraint("source IN ('csv', 'manual')", name="ck_transactions_source"),
        CheckConstraint(
            "(type = 'debit' AND amount < 0) OR (type = 'credit' AND amount > 0)",
            name="ck_transactions_sign",
        ),
        Index("ix_transactions_account_date", "account_id", "date"),
        # Lista de todas as contas, por mês e da mais nova para a mais antiga, já ordenada.
        Index("ix_transactions_date_created", "date", "created_at"),
        # Desfazer uma importação: sem ele o banco varre a tabela toda.
        Index("ix_transactions_import_id", "import_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    account_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("accounts.id"))
    category_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("categories.id"), default=None)
    # Texto do banco é guardado inteiro (`Text`, sem limite): truncar alteraria o dado original.
    description: Mapped[str] = mapped_column(Text)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    # `date` = data do lançamento/compra; `effective_date` = data de caixa
    # (conta corrente: igual a `date`; cartão: vencimento da fatura). O serviço preenche as duas.
    date: Mapped[Date_] = mapped_column(Date)
    effective_date: Mapped[Date_] = mapped_column(Date, index=True)
    type: Mapped[str] = mapped_column(String(10))
    source: Mapped[str] = mapped_column(String(10))
    raw_data: Mapped[dict | None] = mapped_column(JSON, default=None)  # linha original do arquivo
    # Tipo do lançamento como o banco informa (ex.: "Compra no débito"). Nunca é editado.
    bank_type: Mapped[str | None] = mapped_column(Text, default=None)
    # Identificador único dado pelo banco, quando o arquivo traz (base do dedup_hash).
    external_id: Mapped[str | None] = mapped_column(Text, default=None)
    # Anotação do usuário. É separada de `description`, que guarda o texto original do banco.
    note: Mapped[str | None] = mapped_column(Text, default=None)
    import_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("import_logs.id"), default=None)
    # Um id novo, igual nas duas pontas de uma transferência confirmada pelo usuário. Sem FK: quem
    # apaga uma ponta solta a outra (ver `services/bill_links.py`).
    transfer_pair_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, index=True, default=None)
    installment_number: Mapped[int | None] = mapped_column(default=None)
    total_installments: Mapped[int | None] = mapped_column(default=None)
    installment_purchase_date: Mapped[Date_ | None] = mapped_column(Date, default=None)
    exclude_from_reports: Mapped[bool] = mapped_column(Boolean, default=False)
    # Quem escolheu a categoria: True = o usuário; False = as regras; None = lançamento antigo,
    # de antes desta coluna (não dá para saber). Reaplicar regras nunca mexe no que é True.
    category_chosen_by_user: Mapped[bool | None] = mapped_column(Boolean, default=None)
    # Descrição + tipo + nota, sem acento e em maiúsculas. Derivado: ver `_fill_search_text`.
    search_text: Mapped[str] = mapped_column(Text, default="", server_default="")
    dedup_hash: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC)
    )

    import_log: Mapped[ImportLog | None] = relationship(back_populates="transactions")


@event.listens_for(Transaction, "before_insert")
@event.listens_for(Transaction, "before_update")
def _fill_search_text(_mapper, _connection, transaction: Transaction) -> None:
    """Mantém `search_text` em dia sempre que o lançamento é gravado.

    É um evento (e não uma linha em cada serviço) porque o campo é só uma cópia derivada: se
    alguém esquecesse de atualizá-lo, a busca falharia em silêncio.
    """
    transaction.search_text = build_search_text(
        transaction.description, transaction.bank_type, transaction.note
    )
