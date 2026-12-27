"""Dados fictícios do modo demo, no formato dos CSVs do Nubank. Funções puras, sem banco.

Pessoas, valores e compras são inventados; algumas marcas conhecidas (Uber, 99, Spotify, Netflix,
Amazon) aparecem só para acionar as regras padrão. Os dados são **determinísticos**: cada mês é
sorteado com uma semente que depende só do ano e do mês, e o mês é gerado inteiro antes de cortar
o que ainda está no futuro. Assim, rodar de novo amanhã só acrescenta linhas; as antigas saem
idênticas, e a deduplicação da importação as reconhece.
"""

import calendar
import csv
import io
import random
import uuid
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from app.services.card_cycle import bill_due_date

MONTHS = 6  # o mês atual e os cinco anteriores
CLOSING_DAY = 28
DUE_DAY = 5

_ID_NAMESPACE = uuid.UUID("5b0f3c1a-0d4e-4f55-9a57-1de3c0de0001")

# (loja, menor valor e maior valor em centavos, quantas vezes por mês)
_CARD_HABITS = [
    ("Uber *Trip", 900, 3200, 6),
    ("99 Tecnologia Ltda", 800, 2600, 3),
    ("IFD*Sabor da Vila", 2500, 6800, 4),
    ("Cantina Estrela Azul", 1200, 2900, 7),
    ("Padaria Trigo Dourado", 600, 2200, 4),
    ("Supermercado Bom Caminho", 7000, 21000, 2),
    ("Farmacia Vida Leve", 1500, 9000, 1),
    ("Cinema Lumen", 2400, 5200, 1),
    ("Bar do Farol Verde", 3500, 9500, 1),
    ("Livraria Pagina Solta", 2500, 8000, 1),
]
# (loja, valor em centavos, dia do mês)
_CARD_SUBSCRIPTIONS = [("Spotify", 2190, 3), ("Netflix.com", 4490, 15)]
# (loja, valor da parcela, total de parcelas, compra nova a cada N meses, deslocamento, dia)
# As duas primeiras recomeçam assim que terminam e nunca terminam no mesmo mês (uma acaba sempre em
# mês ímpar da contagem e a outra em mês par), então sempre existe alguma parcela em andamento.
_INSTALLMENT_PLANS = [
    ("Magazine Orbital Marketplace", 18990, 10, 10, 0, 1),
    ("Amazon Fones Aurora", 7450, 6, 6, 1, 1),
    ("Curso de Idiomas Horizonte", 12900, 3, 5, 0, 2),
]


@dataclass(frozen=True)
class DemoFile:
    """Um CSV inventado, pronto para passar pela importação de verdade."""

    account: str  # "checking" | "card"
    filename: str
    content: bytes


@dataclass(frozen=True)
class _Entry:
    day: date
    title: str  # no cartão é a loja; na conta é "Tipo - detalhe"
    amount: Decimal  # convenção do app: saída < 0, entrada > 0


def first_day_of_window(today: date) -> date:
    year, month = _shift(today.year, today.month, 1 - MONTHS)
    return date(year, month, 1)


def demo_files(today: date) -> list[DemoFile]:
    """Um extrato e uma fatura por mês, do mais antigo ao atual, só até `today`."""
    files = []
    for back in range(MONTHS - 1, -1, -1):
        year, month = _shift(today.year, today.month, -back)
        payment = _bill_payment(year, month)
        card = [*_card_purchases(year, month), payment]
        statement = [
            *_statement_entries(year, month),
            _Entry(payment.day, "Pagamento de fatura", -payment.amount),
        ]
        suffix = f"{year}-{month:02d}.csv"
        files.append(
            DemoFile("checking", f"demo-extrato-{suffix}", _statement_csv(statement, today))
        )
        files.append(DemoFile("card", f"demo-fatura-{suffix}", _card_csv(card, today)))
    return files


def _shift(year: int, month: int, delta: int) -> tuple[int, int]:
    index = year * 12 + month - 1 + delta
    return index // 12, index % 12 + 1


def _money(cents: int) -> Decimal:
    return Decimal(cents).scaleb(-2)  # sem passar por float


def _rng(kind: str, year: int, month: int) -> random.Random:
    return random.Random(f"zorzi-demo/{kind}/{year}-{month}")


def _card_purchases(year: int, month: int) -> list[_Entry]:
    rng = _rng("card", year, month)
    last = calendar.monthrange(year, month)[1]
    entries = [
        _Entry(date(year, month, 1), "Cafe Aurora", -_money(rng.randint(700, 1800))),
        _Entry(date(year, month, 20), "Barbearia Dom Nuvem", -_money(4500)),
    ]
    for shop, low, high, times in _CARD_HABITS:
        for _ in range(times):
            day = date(year, month, rng.randint(1, last))
            entries.append(_Entry(day, shop, -_money(rng.randint(low, high))))
    for shop, cents, day in _CARD_SUBSCRIPTIONS:
        entries.append(_Entry(date(year, month, day), shop, -_money(cents)))

    month_index = year * 12 + month - 1
    for shop, cents, total, every, shift, day in _INSTALLMENT_PLANS:
        number = (month_index + shift) % every + 1
        if number <= total:
            title = f"{shop} - Parcela {number}/{total}"
            entries.append(_Entry(date(year, month, day), title, -_money(cents)))
    return sorted(entries, key=lambda entry: entry.day)


def _bill_payment(year: int, month: int) -> _Entry:
    """Pagamento, no dia do vencimento, da fatura que fechou no mês anterior."""
    due = date(year, month, DUE_DAY)
    total = sum(
        (
            -entry.amount
            for back in (2, 1)
            for entry in _card_purchases(*_shift(year, month, -back))
            if bill_due_date(entry.day, CLOSING_DAY, DUE_DAY) == due
        ),
        Decimal(0),
    )
    return _Entry(due, "Pagamento recebido", total)


def _statement_entries(year: int, month: int) -> list[_Entry]:
    rng = _rng("checking", year, month)

    def on(day: int, title: str, cents: int) -> _Entry:
        return _Entry(date(year, month, day), title, _money(cents))

    def pix_to(name: str, cpf: str) -> str:
        return f"Transferência enviada pelo Pix - {name} - •••.{cpf}-•• - BANCO FICTICIO (000)"

    entries = [
        on(1, "Compra no débito - Padaria Trigo Dourado", -rng.randint(500, 1500)),
        on(5, "Transferência Recebida - Estudio Pixel Imaginario", 420000),
        on(6, "Aplicação RDB", -rng.choice([30000, 40000, 50000])),
        on(8, pix_to("Otavio Exemplo Prado", "111.222"), -85000),
        on(10, "Compra no débito - Academia Corpo Livre", -9990),
        on(12, "Pagamento de boleto efetuado - Provedor Nuvem Fibra", -10990),
        on(
            rng.randint(13, 27),
            pix_to("Marina Ficticia Lopes", "333.444"),
            -rng.randint(2000, 12000),
        ),
        on(
            rng.randint(13, 27),
            "Transferência Recebida - Caio Inventado Reis",
            rng.randint(1500, 9000),
        ),
        on(rng.randint(2, 27), "Compra no débito - Cantina Estrela Azul", -rng.randint(900, 2500)),
    ]
    if month % 2 == 0:
        entries.append(on(18, "Transferência Recebida - Cliente Freela Modelo", 65000))
    if month % 3 == 0:
        entries.append(on(22, "Resgate RDB", 25000))
    return sorted(entries, key=lambda entry: entry.day)


def _write_csv(header: list[str], rows: list[list[str]]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(header)
    writer.writerows(rows)
    return buffer.getvalue().encode("utf-8")


def _card_csv(entries: list[_Entry], today: date) -> bytes:
    """Como o Nubank exporta a fatura: compra positiva, vírgula decimal."""
    rows = [
        [entry.day.isoformat(), entry.title, f"{-entry.amount:.2f}".replace(".", ",")]
        for entry in sorted(entries, key=lambda entry: entry.day)
        if entry.day <= today
    ]
    return _write_csv(["date", "title", "amount"], rows)


def _statement_csv(entries: list[_Entry], today: date) -> bytes:
    rows = []
    for entry in sorted(entries, key=lambda entry: entry.day):
        if entry.day > today:
            continue
        # O identificador não pode mudar entre execuções: sai da data e do texto do lançamento.
        external_id = uuid.uuid5(_ID_NAMESPACE, f"{entry.day.isoformat()}/{entry.title}")
        rows.append([f"{entry.day:%d/%m/%Y}", f"{entry.amount:.2f}", str(external_id), entry.title])
    return _write_csv(["Data", "Valor", "Identificador", "Descrição"], rows)
