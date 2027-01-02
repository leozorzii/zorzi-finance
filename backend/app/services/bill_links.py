"""Liga o pagamento de fatura do extrato da conta ao pagamento recebido pelo cartão.

O mesmo dinheiro aparece duas vezes: "Pagamento de fatura" (saída na conta) e "Pagamento
recebido" (entrada no cartão). Ligar os dois grava um `transfer_pair_id` novo, igual nas duas
linhas. Nada é ligado sozinho: o app sugere e o usuário confirma.

A ligação é entre os dois pagamentos, e não entre o pagamento e o total da fatura: por isso um
pagamento parcial é só mais um par. Ela não muda os relatórios (pagamento de fatura já fica
sempre de fora).

Um par com uma ponta só (confirmação feita enquanto a importação do outro lado era desfeita) vale
como não ligado: o lançamento volta a ser sugerido, e a próxima ligação grava por cima.
"""

import uuid
from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from app.models import Account, Transaction
from app.services.card_cycle import due_date_of_bill
from app.services.reports_scope import is_bill_payment

# As duas pontas são o mesmo pagamento: a folga só cobre fim de semana e compensação.
MAX_DAYS_APART = 5


class BillLinkError(Exception):
    """O par não pode ser ligado. A mensagem é para o usuário."""


@dataclass(frozen=True)
class PaymentSide:
    """Uma das duas pontas. `amount` é sempre positivo."""

    transaction_id: uuid.UUID
    account_id: uuid.UUID
    institution: str
    date: date
    amount: Decimal


@dataclass(frozen=True)
class Match:
    payment: PaymentSide  # saída na conta corrente
    receipt: PaymentSide  # entrada no cartão
    ambiguous: bool  # uma das pontas tem outro candidato


def match_candidates(
    payments: Sequence[PaymentSide], receipts: Sequence[PaymentSide]
) -> list[Match]:
    """Função pura: todos os pares possíveis (mesmo banco, mesmo valor, datas próximas)."""
    pairs = [
        (payment, receipt)
        for payment in payments
        for receipt in receipts
        if payment.institution == receipt.institution
        and payment.amount == receipt.amount
        and abs((payment.date - receipt.date).days) <= MAX_DAYS_APART
    ]
    per_payment = Counter(payment.transaction_id for payment, _ in pairs)
    per_receipt = Counter(receipt.transaction_id for _, receipt in pairs)
    return [
        Match(
            payment,
            receipt,
            ambiguous=per_payment[payment.transaction_id] > 1
            or per_receipt[receipt.transaction_id] > 1,
        )
        for payment, receipt in pairs
    ]


def nearest_due_date(paid_on: date, closing_day: int, due_day: int) -> date:
    """Vencimento do cartão mais próximo do pagamento (antecipado ou atrasado)."""
    index = paid_on.year * 12 + paid_on.month - 1
    dues = []
    for month_index in range(index - 2, index + 2):
        year, month = divmod(month_index, 12)
        dues.append(due_date_of_bill(year, month + 1, closing_day, due_day))
    return min(dues, key=lambda due: abs((due - paid_on).days))


@dataclass(frozen=True)
class Suggestion:
    match: Match
    bill_due_date: date
    bill_total: Decimal | None  # None = nenhuma compra dessa fatura foi importada


@dataclass(frozen=True)
class Link:
    pair_id: uuid.UUID
    payment: PaymentSide
    receipt: PaymentSide


@dataclass(frozen=True)
class BillPayments:
    suggestions: list[Suggestion]
    links: list[Link]
    unmatched: list[PaymentSide]  # pagamentos da conta sem a ponta do cartão
    account_names: dict[uuid.UUID, str]
    orphan_pair_ids: set[uuid.UUID]  # ids que sobraram numa ponta só


def _load_sides(session: Session) -> list[tuple[Account, Transaction]]:
    """Todos os pagamentos de fatura, dos dois lados, do mais novo ao mais antigo."""
    query = (
        select(Account, Transaction)
        .join(Transaction, Transaction.account_id == Account.id)
        # Filtro grosso no banco; quem decide é `is_bill_payment`, a mesma regra da importação.
        .where(Transaction.search_text.contains("PAGAMENTO"))
        .order_by(Transaction.date.desc(), Transaction.id)
    )
    return [
        (account, transaction)
        for account, transaction in session.execute(query)
        if is_bill_payment(transaction.description, transaction.bank_type)
        # Na conta o pagamento sai; no cartão ele entra.
        and (transaction.amount < 0) == (account.type == "checking")
    ]


def _side(account: Account, transaction: Transaction) -> PaymentSide:
    return PaymentSide(
        transaction_id=transaction.id,
        account_id=account.id,
        institution=account.institution,
        date=transaction.date,
        amount=abs(transaction.amount),
    )


def _bill_total(session: Session, card: Account, due: date) -> Decimal | None:
    """Compras (menos estornos) já importadas na fatura que vence em `due`."""
    rows = session.execute(
        select(Transaction.amount, Transaction.description, Transaction.bank_type).where(
            Transaction.account_id == card.id, Transaction.effective_date == due
        )
    )
    total = -sum(
        (amount for amount, text, kind in rows if not is_bill_payment(text, kind)), Decimal(0)
    )
    return total if total > 0 else None


def load_bill_payments(session: Session) -> BillPayments:
    accounts: dict[uuid.UUID, Account] = {}
    payments: list[PaymentSide] = []
    receipts: list[PaymentSide] = []
    paired: dict[uuid.UUID, dict[str, PaymentSide]] = {}
    loaded = _load_sides(session)
    sides_per_pair = Counter(
        transaction.transfer_pair_id
        for _, transaction in loaded
        if transaction.transfer_pair_id is not None
    )
    orphans = {pair_id for pair_id, count in sides_per_pair.items() if count == 1}
    for account, transaction in loaded:
        accounts[account.id] = account
        side = _side(account, transaction)
        kind = "payment" if account.type == "checking" else "receipt"
        if transaction.transfer_pair_id is not None and transaction.transfer_pair_id not in orphans:
            paired.setdefault(transaction.transfer_pair_id, {})[kind] = side
        else:
            (payments if kind == "payment" else receipts).append(side)

    suggestions = []
    for match in match_candidates(payments, receipts):
        card = accounts[match.receipt.account_id]
        due = nearest_due_date(match.payment.date, card.closing_day, card.due_day)
        suggestions.append(Suggestion(match, due, _bill_total(session, card, due)))
    # Do mais novo ao mais antigo; entre candidatos do mesmo pagamento, vence o mais próximo.
    suggestions.sort(key=lambda s: abs((s.bill_due_date - s.match.payment.date).days))
    suggestions.sort(key=lambda s: s.match.payment.date, reverse=True)

    suggested = {s.match.payment.transaction_id for s in suggestions}
    return BillPayments(
        suggestions=suggestions,
        links=[
            Link(pair_id, sides["payment"], sides["receipt"])
            for pair_id, sides in paired.items()
            if len(sides) == 2
        ],
        unmatched=[p for p in payments if p.transaction_id not in suggested],
        account_names={account_id: account.name for account_id, account in accounts.items()},
        orphan_pair_ids=orphans,
    )


def link_payment(
    session: Session,
    payment_id: uuid.UUID,
    receipt_id: uuid.UUID,
    require_unique: bool = False,
) -> uuid.UUID:
    """Confirma um par. Só aceita o que o app sugeriria agora.

    A escolha à mão vale também para um caso ambíguo; o lote (`require_unique`) não.
    """
    current = load_bill_payments(session)
    candidates = {
        (s.match.payment.transaction_id, s.match.receipt.transaction_id): s.match.ambiguous
        for s in current.suggestions
    }
    if (payment_id, receipt_id) not in candidates:
        raise BillLinkError("Este par não está mais disponível. Atualize a página.")
    if require_unique and candidates[(payment_id, receipt_id)]:
        raise BillLinkError("Agora há mais de uma correspondência: escolha o par à mão.")

    pair_id = uuid.uuid4()
    # A condição no próprio UPDATE impede que duas confirmações ao mesmo tempo usem a mesma ponta.
    updated = session.execute(
        update(Transaction)
        .where(
            Transaction.id.in_([payment_id, receipt_id]),
            # Só os órfãos vistos nesta leitura: um par gravado depois dela não é sobrescrito.
            or_(
                Transaction.transfer_pair_id.is_(None),
                Transaction.transfer_pair_id.in_(current.orphan_pair_ids),
            ),
        )
        .values(transfer_pair_id=pair_id)
    ).rowcount
    if updated != 2:
        session.rollback()
        raise BillLinkError("Um dos lançamentos já foi ligado. Atualize a página.")
    session.commit()
    return pair_id


def unlink_pair(session: Session, pair_id: uuid.UUID) -> None:
    removed = session.execute(
        update(Transaction)
        .where(Transaction.transfer_pair_id == pair_id)
        .values(transfer_pair_id=None)
    ).rowcount
    if not removed:
        raise LookupError("Ligação não encontrada.")
    session.commit()


def unlink_pairs_of_import(session: Session, import_id: uuid.UUID) -> None:
    """Antes de desfazer um lote: solta a outra ponta (o par não tem FK). Não faz commit."""
    pairs = session.scalars(
        select(Transaction.transfer_pair_id).where(
            Transaction.import_id == import_id, Transaction.transfer_pair_id.is_not(None)
        )
    ).all()
    if pairs:
        session.execute(
            update(Transaction)
            .where(Transaction.transfer_pair_id.in_(pairs))
            .values(transfer_pair_id=None)
        )
