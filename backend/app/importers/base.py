"""Estrutura normalizada devolvida por todos os importers, e os erros de importação."""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal


class ImportFileError(Exception):
    """Erro de arquivo. A mensagem é para o usuário (pt-BR) e nunca inclui descrição ou valor."""


class UnknownFormatError(ImportFileError):
    """O arquivo não bate com nenhum formato conhecido."""


class InvalidRowError(ImportFileError):
    """Uma linha do arquivo está inválida; `line_number` conta o cabeçalho como linha 1."""

    def __init__(self, line_number: int, reason: str) -> None:
        self.line_number = line_number
        self.reason = reason
        super().__init__(f"Linha {line_number} inválida: {reason}.")


@dataclass(frozen=True)
class ParsedTransaction:
    """Um lançamento já normalizado.

    Convenção de sinal do banco: `amount < 0` é saída (`debit`), `amount > 0` é entrada (`credit`).
    """

    date: date
    description: str  # título sem o sufixo de parcela
    original_title: str  # título exatamente como veio no arquivo
    amount: Decimal
    type: str  # "debit" | "credit"
    raw_data: dict[str, str]  # linha original, para depurar e reprocessar
    installment_number: int | None = None
    total_installments: int | None = None
    is_bill_payment: bool = False  # pagamento de fatura: não é gasto
    # Tipo do lançamento como o banco informa ("Compra no débito", "Aplicação RDB"). Só existe
    # nos formatos que trazem esse dado (extrato da conta); `description` nunca o inclui.
    bank_type: str | None = None
    # Identificador único do lançamento dado pelo banco. Quando existe, é a base da deduplicação.
    external_id: str | None = None
