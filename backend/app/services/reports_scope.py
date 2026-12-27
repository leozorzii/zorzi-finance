"""O que entra nos relatórios de gasto: a mesma regra para importar, editar e reaplicar regras."""

from app.importers.nubank_card import BILL_PAYMENT_TITLE
from app.importers.nubank_statement import BILL_PAYMENT_TYPE
from app.models.category import EXCLUDED_KINDS
from app.services.text import normalize_text


def is_bill_payment(description: str, bank_type: str | None) -> bool:
    """Reconhece o pagamento de fatura num lançamento já salvo.

    No extrato da conta ele vem no tipo ("Pagamento de fatura"); na fatura do cartão, que não
    tem tipo, vem na descrição ("Pagamento recebido").
    """
    if bank_type:
        return normalize_text(bank_type) == BILL_PAYMENT_TYPE
    return normalize_text(description).startswith(BILL_PAYMENT_TITLE)


def is_excluded_from_reports(category_kind: str | None, *, bill_payment: bool) -> bool:
    """Decide `exclude_from_reports` a partir da categoria final (None = sem categoria).

    Pagamento de fatura fica sempre de fora: as compras já contam no cartão, então contar o
    pagamento também somaria o mesmo gasto duas vezes.
    """
    return bill_payment or category_kind in EXCLUDED_KINDS
