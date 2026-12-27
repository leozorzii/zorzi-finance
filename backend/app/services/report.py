"""Relatório mensal de gastos em CSV, para abrir numa planilha.

Usa o mesmo filtro do dashboard (`spending_conditions`), então a soma da coluna "Gasto" é o total
do mês que aparece na tela.
"""

import csv
import io
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction
from app.schemas.dashboard import BankFilter, DateBasis
from app.services.dashboard import (
    UNCATEGORIZED,
    considered_span,
    day_column,
    selected_banks,
    spending_conditions,
)

HEADER = ["Compra", "Caixa", "Conta", "Descrição", "Categoria", "Gasto (R$)"]
# Começos que uma planilha interpreta como fórmula (inclusive as versões de largura total).
FORMULA_STARTS = ("=", "+", "-", "@", "＝", "＋", "－", "＠")


def spreadsheet_text(value: str) -> str:
    """Impede que um texto vindo do banco seja executado como fórmula ao abrir o arquivo.

    Quebras de linha e tabulações viram espaço e, se o texto começar como fórmula, ganha um
    apóstrofo na frente. Só a cópia exportada muda; o que está salvo continua igual.
    """
    clean = value.replace("\r", " ").replace("\n", " ").replace("\t", " ").strip()
    return f"'{clean}" if clean.startswith(FORMULA_STARTS) else clean


def monthly_csv(
    session: Session,
    *,
    bank: BankFilter,
    basis: DateBasis,
    year: int,
    month: int,
    today: date,
) -> bytes:
    span = considered_span(year, month, today, basis)
    day = day_column(basis)
    query = (
        select(Transaction, Account.name, Category.name)
        .join(Account, Account.id == Transaction.account_id)
        .outerjoin(Category, Category.id == Transaction.category_id)
        .where(
            *spending_conditions(selected_banks(session, bank)),
            day.between(span.start, span.end),
        )
        .order_by(day, Transaction.created_at, Transaction.id)
    )

    out = io.StringIO(newline="")
    # ";" e vírgula decimal: é o que o Excel em português espera.
    writer = csv.writer(out, delimiter=";")
    writer.writerow(HEADER)
    for transaction, account_name, category_name in session.execute(query):
        writer.writerow(
            [
                transaction.date.strftime("%d/%m/%Y"),
                transaction.effective_date.strftime("%d/%m/%Y"),
                spreadsheet_text(account_name),
                spreadsheet_text(transaction.description or transaction.bank_type or ""),
                spreadsheet_text(category_name or UNCATEGORIZED.name),
                f"{-transaction.amount:.2f}".replace(".", ","),  # Decimal, sem passar por float
            ]
        )
    return out.getvalue().encode("utf-8-sig")
