"""Parcelas que ainda vão cair nas próximas faturas, calculadas a partir do que foi importado.

Nada é gravado: a projeção é refeita a cada consulta, então importar, reimportar ou desfazer uma
fatura já basta para ela se atualizar.

Três ideias sustentam a conta:

1. **Em que fatura está cada linha.** Um arquivo importado é uma fatura: vale o mês de fechamento
   da maioria das compras à vista dele. Assim a conta funciona tanto se o banco datar a parcela no
   mês da cobrança quanto se repetir a data da compra original. Exceção: se o mesmo arquivo traz
   a mesma compra com datas que avançam junto com o número, ele junta várias faturas e vale a
   data de cada linha.
2. **Que linhas são da mesma compra.** Mesmo cartão, nome, total de parcelas e mês da 1ª parcela
   (mês da fatura menos o número da parcela), com valor quase igual. Uma compra tem cada número
   uma vez só: duas "1/3" iguais são duas compras.
3. **O que falta.** As parcelas depois da maior já importada, uma por fatura. Uma fatura em que o
   cartão já cobrou parcelas seguintes (2ª em diante) e não trouxe esta não a receberá mais, então
   não entra na projeção. Só compras à vista ou 1ªs parcelas não bastam: a fatura pode estar aberta.

Quando as datas não deixam claro em que fatura a parcela está (mesma data em números diferentes,
ou data que não bate com a fatura do arquivo), a previsão sai marcada como `ambiguous`.

`bill` é o número do mês em que a fatura fecha (ano * 12 + mês), para somar meses sem calendário.
"""

import uuid
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account, Category, Transaction
from app.services.card_cycle import closing_month, due_date_of_bill
from app.services.text import normalize_text

CENT = Decimal("0.01")
# Um arquivo com compras à vista espalhadas por mais meses que isto não é uma fatura só.
MAX_CLOSING_MONTHS_PER_BILL = 2


@dataclass(frozen=True)
class Card:
    id: uuid.UUID
    name: str
    closing_day: int
    due_day: int


@dataclass(frozen=True)
class CardRow:
    """Um lançamento de cartão, parcelado ou não (os à vista ajudam a datar o arquivo)."""

    card_id: uuid.UUID
    import_id: uuid.UUID | None
    date: date
    amount: Decimal
    description: str
    installment_number: int | None
    total_installments: int | None
    category_name: str | None = None
    category_color: str | None = None


@dataclass(frozen=True)
class UpcomingInstallment:
    card: Card
    description: str
    category_name: str | None
    category_color: str | None
    installment_number: int
    total_installments: int
    amount: Decimal  # positivo: é quanto vai ser cobrado
    due_date: date
    ambiguous: bool  # as datas não deixam certo em que fatura cai


@dataclass(frozen=True)
class Projection:
    items: list[UpcomingInstallment]  # por vencimento
    past_due_count: int  # previstas para faturas que já venceram e não foram importadas


def load_projection(session: Session, today: date) -> Projection:
    cards = [
        Card(account.id, account.name, account.closing_day, account.due_day)
        for account in session.scalars(select(Account).where(Account.type == "credit_card"))
    ]
    query = (
        select(
            Transaction.account_id,
            Transaction.import_id,
            Transaction.date,
            Transaction.amount,
            Transaction.description,
            Transaction.installment_number,
            Transaction.total_installments,
            Category.name,
            Category.color,
        )
        .outerjoin(Category, Category.id == Transaction.category_id)
        .where(Transaction.account_id.in_([card.id for card in cards]))
    )
    return project_installments([CardRow(*found) for found in session.execute(query)], cards, today)


def project_installments(rows: Sequence[CardRow], cards: Iterable[Card], today: date) -> Projection:
    by_id = {card.id: card for card in cards}
    file_bills = _file_bills(rows, by_id)

    several_bills = _files_joining_bills(rows, by_id)

    def bill_of(row: CardRow) -> int:
        if row.import_id in several_bills:
            return _closing_bill(row, by_id[row.card_id])
        return file_bills.get(row.import_id) or _closing_bill(row, by_id[row.card_id])

    last_imported: dict[uuid.UUID, int] = {}
    for row in rows:
        # Só cobrança mostra até onde o cartão já foi: um estorno "2/2" (positivo) não conta.
        if (row.installment_number or 0) >= 2 and row.amount < 0:
            last_imported[row.card_id] = max(bill_of(row), last_imported.get(row.card_id, 0))

    same_name: dict[tuple, list[tuple[int, CardRow]]] = defaultdict(list)
    for row in rows:
        if row.total_installments and row.installment_number and row.amount < 0:
            first_bill = bill_of(row) - row.installment_number + 1
            key = (
                row.card_id,
                normalize_text(row.description),
                row.total_installments,
                first_bill,
            )
            same_name[key].append((bill_of(row), row))

    unclear = _unclear_names(rows, by_id, bill_of)
    items: list[UpcomingInstallment] = []
    past_due = 0
    for (card_id, name, total, _first), found in same_name.items():
        card = by_id[card_id]
        for bill, latest in _latest_of_each_purchase(found, total):
            for number in range(latest.installment_number + 1, total + 1):
                due_bill = bill + number - latest.installment_number
                if due_bill <= last_imported.get(card_id, 0):
                    continue
                year, month = divmod(due_bill - 1, 12)
                due = due_date_of_bill(year, month + 1, card.closing_day, card.due_day)
                if due < today:
                    past_due += 1
                    continue
                items.append(
                    UpcomingInstallment(
                        card=card,
                        description=latest.description,
                        category_name=latest.category_name,
                        category_color=latest.category_color,
                        installment_number=number,
                        total_installments=total,
                        amount=-latest.amount,
                        due_date=due,
                        ambiguous=(card_id, name, total) in unclear,
                    )
                )
    items.sort(
        key=lambda i: (
            i.due_date,
            i.card.name,
            normalize_text(i.description),
            i.installment_number,
            i.amount,
        )
    )
    return Projection(items=items, past_due_count=past_due)


def _closing_bill(row: CardRow, card: Card) -> int:
    year, month = closing_month(row.date, card.closing_day)
    return year * 12 + month


def _file_bills(rows: Sequence[CardRow], cards: dict[uuid.UUID, Card]) -> dict[uuid.UUID, int]:
    """A fatura de cada arquivo importado; arquivos que parecem juntar várias ficam de fora."""
    single: dict[uuid.UUID, Counter[int]] = defaultdict(Counter)  # compras à vista
    every: dict[uuid.UUID, Counter[int]] = defaultdict(Counter)
    for row in rows:
        if row.import_id is None:
            continue
        bill = _closing_bill(row, cards[row.card_id])
        every[row.import_id][bill] += 1
        if row.total_installments is None and row.amount < 0:
            single[row.import_id][bill] += 1

    bills = {}
    for import_id, counts in every.items():
        counts = single.get(import_id) or counts
        if len(counts) <= MAX_CLOSING_MONTHS_PER_BILL:
            bills[import_id] = max(counts, key=lambda bill: (counts[bill], bill))
    return bills


def _files_joining_bills(rows: Sequence[CardRow], cards: dict[uuid.UUID, Card]) -> set[uuid.UUID]:
    """Arquivos em que a mesma compra aparece em faturas seguidas, pelas datas das linhas."""
    seen: dict[tuple, int] = {}
    joined = set()
    for row in rows:
        if row.import_id is None or not row.total_installments or not row.installment_number:
            continue
        bill = _closing_bill(row, cards[row.card_id])
        key = (
            row.import_id,
            normalize_text(row.description),
            row.total_installments,
            bill - row.installment_number,  # igual quando data e número avançam juntos
        )
        if seen.setdefault(key, bill) != bill:
            joined.add(row.import_id)
    return joined


def _unclear_names(
    rows: Sequence[CardRow], cards: dict[uuid.UUID, Card], bill_of: Callable[[CardRow], int]
) -> set[tuple]:
    """(cartão, nome, total) em que as datas não batem com a ideia de uma parcela por fatura."""
    numbers_on_date: dict[tuple, int] = {}
    unclear = set()
    for row in rows:
        if not row.total_installments or not row.installment_number or row.amount >= 0:
            continue
        key = (row.card_id, normalize_text(row.description), row.total_installments)
        number = row.installment_number
        repeated = numbers_on_date.setdefault((*key, row.date), number) != number
        moved = number >= 2 and _closing_bill(row, cards[row.card_id]) != bill_of(row)
        if repeated or moved:
            unclear.add(key)
    return unclear


def _latest_of_each_purchase(
    found: list[tuple[int, CardRow]], total: int
) -> list[tuple[int, CardRow]]:
    """Separa as linhas de mesmo nome em compras e devolve a última parcela de cada uma.

    O arredondamento faz as parcelas de uma compra diferirem em centavos (33,34 + 33,33 + 33,33),
    no máximo um centavo por parcela. Cada linha entra na compra de valor mais próximo que ainda
    não tem aquele número.
    """
    purchases: list[dict[int, tuple[int, CardRow]]] = []
    ordered = sorted(found, key=lambda f: (f[1].installment_number, f[1].amount, f[1].date))
    for bill, row in ordered:
        candidates = [
            (abs(purchase[max(purchase)][1].amount - row.amount), index)
            for index, purchase in enumerate(purchases)
            if row.installment_number not in purchase
        ]
        difference, index = min(candidates, default=(None, None))
        if difference is None or difference > total * CENT:
            purchases.append({row.installment_number: (bill, row)})
        else:
            purchases[index][row.installment_number] = (bill, row)
    return [purchase[max(purchase)] for purchase in purchases]
