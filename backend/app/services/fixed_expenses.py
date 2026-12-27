"""Gastos fixos fora da fatura: recorrência, ocorrências por mês e pagamento.

Regras:
- a ocorrência de um mês não é guardada: sai da versão com o maior `starts_on` até aquele mês, então
  mudar o valor não reescreve o passado; só o pagamento é gravado;
- dia 31 (ou 29, 30) em mês curto vence no último dia do mês;
- marcar como pago NUNCA cria lançamento, e o gasto realizado continua vindo só dos importados;
- o lançamento vinculado é sempre sugerido pelo app e confirmado pelo usuário.
"""

import calendar
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import (
    Account,
    Category,
    FixedExpense,
    FixedExpensePayment,
    FixedExpenseVersion,
    Transaction,
)
from app.schemas.fixed_expense import (
    FixedCategoryRead,
    FixedExpensesRead,
    LinkedTransactionRead,
    OccurrenceRead,
    PaymentRead,
)
from app.services.reports_scope import is_bill_payment
from app.services.text import normalize_text

# Janela em volta do vencimento (menos de meio mês, para meses vizinhos não disputarem).
MAX_DAYS_APART = 10
AMOUNT_TOLERANCE = Decimal("0.20")  # conta de celular e afins variam
MAX_SUGGESTIONS = 3
ZERO = Decimal("0.00")


class FixedExpenseError(Exception):
    """O pedido não é válido. A mensagem é para o usuário."""


class LinkConflictError(FixedExpenseError):
    pass


# --- Funções puras ----------------------------------------------------------------------------


def due_date(month: date, due_day: int) -> date:
    return month.replace(day=min(due_day, calendar.monthrange(month.year, month.month)[1]))


def status_of(paid: bool, due: date, today: date) -> str:
    if paid:
        return "paid"
    return "overdue" if due < today else "expected"


def version_for(versions: Sequence[FixedExpenseVersion], month: date) -> FixedExpenseVersion | None:
    """`versions` em ordem de `starts_on`. None = o gasto ainda não existia nesse mês."""
    found = None
    for version in versions:
        if version.starts_on > month:
            break
        found = version
    return found


@dataclass(frozen=True)
class Candidate:
    """Uma saída da conta corrente que pode ser o pagamento. `amount` é positivo."""

    transaction_id: uuid.UUID
    text: str
    amount: Decimal
    date: date
    account_name: str
    category_id: uuid.UUID | None
    description: str = ""
    bank_type: str | None = None


def suggest(
    candidates: Sequence[Candidate],
    name: str,
    category_id: uuid.UUID | None,
    expected: Decimal,
    due: date,
) -> list[Candidate]:
    """Valor e data próximos; na ordem, quem tem o nome, a categoria e o valor mais parecido."""
    words = [word for word in normalize_text(name).split() if len(word) >= 4]
    close = [
        c
        for c in candidates
        if abs((c.date - due).days) <= MAX_DAYS_APART
        and abs(c.amount - expected) <= expected * AMOUNT_TOLERANCE
    ]
    close.sort(
        key=lambda c: (
            not any(word in normalize_text(c.text) for word in words),
            c.category_id != category_id,
            abs(c.amount - expected),
            abs((c.date - due).days),
            str(c.transaction_id),
        )
    )
    return close[:MAX_SUGGESTIONS]


# --- Consulta ---------------------------------------------------------------------------------


def _linked_read(candidate: Candidate) -> LinkedTransactionRead:
    return LinkedTransactionRead(
        id=candidate.transaction_id,
        description=candidate.description,
        bank_type=candidate.bank_type,
        date=candidate.date,
        amount=candidate.amount,
        account_name=candidate.account_name,
    )


def _candidate(transaction: Transaction, account_name: str) -> Candidate:
    return Candidate(
        transaction_id=transaction.id,
        text=f"{transaction.description} {transaction.bank_type or ''}",
        amount=-transaction.amount,
        date=transaction.date,
        account_name=account_name,
        category_id=transaction.category_id,
        description=transaction.description,
        bank_type=transaction.bank_type,
    )


def _free_candidates(session: Session, start: date, end: date) -> list[Candidate]:
    """Saídas da conta corrente no período que ainda não pagam nenhuma ocorrência.

    Cartão fica de fora: o que passa pela fatura não é gasto "fora da fatura".
    """
    used = select(FixedExpensePayment.transaction_id).where(
        FixedExpensePayment.transaction_id.is_not(None)
    )
    query = (
        select(Transaction, Account.name)
        .join(Account, Account.id == Transaction.account_id)
        .outerjoin(Category, Category.id == Transaction.category_id)
        .where(
            Account.type == "checking",
            Transaction.amount < 0,
            # Gasto de verdade, ou "A confirmar" (ex.: aluguel por Pix a um familiar), que fica
            # fora dos relatórios mas pode ser o pagamento.
            or_(
                Category.kind == "pending",
                Transaction.exclude_from_reports.is_(False)
                & or_(Category.id.is_(None), Category.kind == "expense"),
            ),
            Transaction.date.between(start, end),
            Transaction.id.not_in(used),
        )
    )
    return [
        _candidate(transaction, account_name)
        for transaction, account_name in session.execute(query)
        if not is_bill_payment(transaction.description, transaction.bank_type)
    ]


def _linked(session: Session, ids: Sequence[uuid.UUID]) -> dict[uuid.UUID, Candidate]:
    query = (
        select(Transaction, Account.name)
        .join(Account, Account.id == Transaction.account_id)
        .where(Transaction.id.in_(ids))
    )
    return {t.id: _candidate(t, name) for t, name in session.execute(query)}


def list_month(session: Session, *, month: date, today: date) -> FixedExpensesRead:
    expenses = session.scalars(
        select(FixedExpense)
        .options(selectinload(FixedExpense.versions), selectinload(FixedExpense.payments))
        .order_by(FixedExpense.created_at)
    ).all()
    categories = {c.id: c for c in session.scalars(select(Category))}

    found = []
    for expense in expenses:
        version = version_for(expense.versions, month)
        payment = next((p for p in expense.payments if p.month == month), None)
        # Um mês já pago continua aparecendo mesmo que o gasto tenha sido encerrado depois.
        if version is None or (version.amount is None and payment is None):
            continue
        expected = version.amount if version.amount is not None else payment.amount
        found.append((expense, version, payment, expected, due_date(month, version.due_day)))
    found.sort(key=lambda row: (row[4], row[0].name))

    margin = timedelta(days=MAX_DAYS_APART)
    end_date = min(today, due_date(month, 31) + margin)
    free = _free_candidates(session, month - margin, end_date) if found else []
    linked = _linked(
        session, [p.transaction_id for _, _, p, _, _ in found if p and p.transaction_id]
    )

    items = []
    for expense, version, payment, expected, due in found:
        category = categories[expense.category_id]
        unproven = payment is None or payment.transaction_id is None
        suggestions = (
            suggest(free, expense.name, expense.category_id, expected, due) if unproven else []
        )
        items.append(
            OccurrenceRead(
                expense_id=expense.id,
                name=expense.name,
                category=FixedCategoryRead(
                    id=category.id, name=category.name, color=category.color
                ),
                due_day=version.due_day,
                due_date=due,
                expected=expected,
                status=status_of(payment is not None, due, today),
                ended=expense.versions[-1].amount is None,
                payment=PaymentRead(
                    paid_on=payment.paid_on,
                    amount=payment.amount,
                    transaction=_linked_read(linked[payment.transaction_id])
                    if payment.transaction_id
                    else None,
                )
                if payment
                else None,
                suggestions=[_linked_read(c) for c in suggestions],
            )
        )
    return FixedExpensesRead(
        month=f"{month.year}-{month.month:02d}",
        closed=month < today.replace(day=1),
        expected_total=sum((i.expected for i in items), ZERO),
        paid_total=sum((i.payment.amount for i in items if i.payment), ZERO),
        open_total=sum((i.expected for i in items if not i.payment), ZERO),
        items=items,
    )


# --- Gravação ---------------------------------------------------------------------------------


def _check_category(session: Session, category_id: uuid.UUID) -> None:
    category = session.get(Category, category_id)
    if category is None or category.kind != "expense":
        raise FixedExpenseError("Escolha uma categoria de gasto.")


def _set_version(expense: FixedExpense, month: date, amount: Decimal | None, due_day: int) -> None:
    """A partir de `month` vale isto: versões posteriores deixam de existir."""
    same = next((v for v in expense.versions if v.starts_on == month), None)
    expense.versions[:] = [v for v in expense.versions if v.starts_on <= month]
    if same:
        same.amount, same.due_day = amount, due_day
    else:
        expense.versions.append(
            FixedExpenseVersion(starts_on=month, amount=amount, due_day=due_day)
        )


def _default_month(expense: FixedExpense, today: date) -> date:
    """O mês atual; num gasto que só começa no futuro, o começo dele."""
    return max(today.replace(day=1), expense.versions[0].starts_on)


def create(
    session: Session,
    *,
    name: str,
    category_id: uuid.UUID,
    amount: Decimal,
    due_day: int,
    starts_on: date,
) -> FixedExpense:
    _check_category(session, category_id)
    expense = FixedExpense(name=name, category_id=category_id)
    _set_version(expense, starts_on.replace(day=1), amount, due_day)
    session.add(expense)
    session.commit()
    return expense


def update(
    session: Session,
    expense: FixedExpense,
    *,
    name: str,
    category_id: uuid.UUID,
    amount: Decimal,
    due_day: int,
    starts_on: date | None,
    today: date,
) -> None:
    """Nome e categoria valem para todos os meses; valor e vencimento, de `starts_on` em diante."""
    _check_category(session, category_id)
    expense.name, expense.category_id = name, category_id
    month = starts_on.replace(day=1) if starts_on else _default_month(expense, today)
    current = version_for(expense.versions, month)
    # Só renomear ou trocar a categoria não pode apagar uma mudança já agendada para depois.
    if current is None or (current.amount, current.due_day) != (amount, due_day):
        _set_version(expense, month, amount, due_day)
    session.commit()


def _next_month(month: date) -> date:
    return date(month.year + month.month // 12, month.month % 12 + 1, 1)


def end(session: Session, expense: FixedExpense, today: date) -> None:
    """Encerra a partir do mês atual, ou do primeiro depois dele que ainda não foi pago.

    Um mês já pago continua valendo: se o pagamento for desmarcado (ou a importação desfeita),
    ele volta a ficar em aberto em vez de sumir.
    """
    month = _default_month(expense, today)
    paid = {payment.month for payment in expense.payments}
    while month in paid:
        month = _next_month(month)
    # Preserve o previsto dos meses pagos depois de uma lacuna antes de cortar as versões.
    prepaid = []
    for paid_month in sorted(p for p in paid if p > month):
        version, expected = _occurrence(expense, paid_month)
        prepaid.append((paid_month, expected, version.due_day))
    _set_version(expense, month, None, expense.versions[-1].due_day)
    for paid_month, expected, due_day in prepaid:
        _set_version(expense, paid_month, expected, due_day)
        following = _next_month(paid_month)
        if following not in paid:
            _set_version(expense, following, None, due_day)
    # Nunca chegou a valer e não tem pagamento: não há histórico para guardar.
    if not expense.payments and all(v.amount is None for v in expense.versions):
        session.delete(expense)
    session.commit()


def _occurrence(expense: FixedExpense, month: date) -> tuple[FixedExpenseVersion, Decimal]:
    version = version_for(expense.versions, month)
    if version is None or version.amount is None:
        payment = next((p for p in expense.payments if p.month == month), None)
        if version is None or payment is None:
            raise FixedExpenseError("Este gasto fixo não vale nesse mês.")
        return version, payment.amount
    return version, version.amount


def _save_payment(
    session: Session,
    expense: FixedExpense,
    month: date,
    paid_on: date,
    amount: Decimal,
    transaction_id: uuid.UUID | None,
) -> None:
    payment = next((p for p in expense.payments if p.month == month), None)
    if payment is None:
        payment = FixedExpensePayment(month=month)
        expense.payments.append(payment)
    payment.paid_on, payment.amount, payment.transaction_id = paid_on, amount, transaction_id
    try:
        session.commit()
    except IntegrityError:  # duas confirmações ao mesmo tempo
        session.rollback()
        raise LinkConflictError("Este pagamento já foi registrado. Atualize a página.") from None


def mark_paid(
    session: Session,
    expense: FixedExpense,
    month: date,
    *,
    paid_on: date | None,
    amount: Decimal | None,
    today: date,
) -> None:
    version, expected = _occurrence(expense, month)
    if paid_on and paid_on > today:
        raise FixedExpenseError("A data do pagamento não pode ser futura.")
    paid_on = paid_on or min(due_date(month, version.due_day), today)
    _save_payment(session, expense, month, paid_on, amount or expected, None)


def link(
    session: Session,
    expense: FixedExpense,
    month: date,
    transaction_id: uuid.UUID,
    *,
    today: date,
) -> None:
    """Confirma uma sugestão. Só aceita o que o app sugeriria agora."""
    item = next(
        (
            i
            for i in list_month(session, month=month, today=today).items
            if i.expense_id == expense.id
        ),
        None,
    )
    chosen = next((s for s in item.suggestions if s.id == transaction_id), None) if item else None
    if chosen is None:
        raise LinkConflictError("Este lançamento não está mais disponível. Atualize a página.")
    _save_payment(session, expense, month, chosen.date, chosen.amount, transaction_id)


def unmark_paid(session: Session, expense: FixedExpense, month: date) -> None:
    payment = next((p for p in expense.payments if p.month == month), None)
    if payment is None:
        raise LookupError("Este mês não está marcado como pago.")
    expense.payments.remove(payment)
    session.commit()
