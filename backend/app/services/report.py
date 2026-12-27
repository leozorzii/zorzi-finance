"""Relatório mensal de gastos em CSV, para abrir numa planilha.

Usa os mesmos filtros do dashboard (`spending_conditions`, `refund_conditions`) e a mesma regra de
abatimento, então a soma da coluna "Gasto" é o total líquido do mês que aparece na tela. Reembolso
vira uma linha negativa, só com a parte que abateu gasto ("0,00" se não sobrou o que abater).
"""

import csv
import io
from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction
from app.schemas.dashboard import BankFilter, DateBasis
from app.services.dashboard import (
    UNCATEGORIZED,
    amount_in_cents,
    considered_span,
    day_column,
    load_net_spending,
    refund_conditions,
    refund_key,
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
    banks = selected_banks(session, bank)
    # Quanto o painel abateu em cada (instituição, categoria, mês): as linhas de reembolso repartem
    # exatamente isso entre si, na ordem das datas.
    available: dict[tuple, Decimal] = defaultdict(Decimal)
    for row in load_net_spending(session, basis=basis, banks=banks, until=span.end):
        available[refund_key(row.bank, row.category_id, row.day)] += row.refunded
    query = (
        select(
            Transaction,
            Account.name,
            Account.institution,
            Category.name,
            amount_in_cents(Transaction.amount),
        )
        .join(Account, Account.id == Transaction.account_id)
        .outerjoin(Category, Category.id == Transaction.category_id)
        .where(
            or_(and_(*spending_conditions(banks)), and_(*refund_conditions(banks))),
            day.between(span.start, span.end),
        )
        .order_by(day, Transaction.created_at, Transaction.id)
    )

    out = io.StringIO(newline="")
    # ";" e vírgula decimal: é o que o Excel em português espera.
    writer = csv.writer(out, delimiter=";")
    writer.writerow(HEADER)
    for record in session.execute(query):
        transaction, account_name, institution, category_name, cents = record
        amount = Decimal(cents).scaleb(-2)
        value = -amount
        if amount > 0:  # reembolso
            own_day = transaction.date if basis == "date" else transaction.effective_date
            key = refund_key(institution, str(transaction.category_id), own_day)
            used = min(amount, available[key])
            available[key] -= used
            value = -used if used else Decimal("0.00")
        writer.writerow(
            [
                transaction.date.strftime("%d/%m/%Y"),
                transaction.effective_date.strftime("%d/%m/%Y"),
                spreadsheet_text(account_name),
                spreadsheet_text(transaction.description or transaction.bank_type or ""),
                spreadsheet_text(category_name or UNCATEGORIZED.name),
                f"{value:.2f}".replace(".", ","),  # Decimal, sem passar por float
            ]
        )
    return out.getvalue().encode("utf-8-sig")
