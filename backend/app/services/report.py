import csv
from datetime import date
from io import StringIO

from sqlalchemy.orm import Session

from app.models import Account, Transaction
from app.services.dashboard import Bank, Basis, days, expense_query, money


def literal(text: str) -> str:
    # Planilhas podem interpretar texto vindo do CSV do banco como fórmula.
    clean = text.replace("\r", " ").replace("\n", " ").replace("\t", " ").strip()
    return "'" + clean if clean.startswith(("=", "+", "-", "@")) else clean


def monthly_csv(session: Session, month: date, today: date, bank: Bank, basis: Basis) -> bytes:
    end = min(today, month.replace(day=days(month)))
    query = (
        expense_query(basis, bank, month, end)
        .add_columns(
            Account.name,
            Transaction.date,
            Transaction.effective_date,
            Transaction.description,
            Transaction.bank_type,
        )
        .order_by(
            (Transaction.date if basis == "date" else Transaction.effective_date), Transaction.id
        )
    )
    out = StringIO(newline="")
    writer = csv.writer(out, delimiter=";")
    writer.writerow(["Compra", "Caixa", "Conta", "Descrição", "Categoria", "Gasto (R$)"])
    for (
        _,
        _,
        _,
        category,
        _,
        amount,
        account,
        purchased,
        cash,
        description,
        kind,
    ) in session.execute(query):
        writer.writerow(
            [
                purchased.strftime("%d/%m/%Y"),
                cash.strftime("%d/%m/%Y"),
                literal(account),
                literal(description or kind or "Sem descrição"),
                literal(category or "Sem categoria"),
                money(-amount).replace(".", ","),
            ]
        )
    return out.getvalue().encode("utf-8-sig")
