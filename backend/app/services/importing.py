"""Fluxo de importação: prévia (não salva nada), confirmação e desfazer.

upload -> detectar formato -> parser -> normalizar -> deduplicar -> categorizar
-> prévia -> confirmar
"""

import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session

from app.importers.base import ImportFileError, ParsedTransaction
from app.importers.detect import NUBANK_CARD, NUBANK_STATEMENT, parse_file
from app.models import Account, Category, ImportLog, Transaction
from app.services.bill_links import unlink_pairs_of_import
from app.services.card_cycle import effective_date_for
from app.services.categorization import categorize, load_rule_set
from app.services.dedup import build_dedup_hashes
from app.services.reports_scope import is_excluded_from_reports
from app.services.rule_engine import RuleInput

# Qual tipo de conta aceita cada formato de arquivo.
FORMAT_ACCOUNT_TYPE = {NUBANK_CARD: "credit_card", NUBANK_STATEMENT: "checking"}


class ImportConflictError(Exception):
    """Outra importação gravou ao mesmo tempo e não deu para concluir. Nada foi salvo."""

    def __init__(self) -> None:
        super().__init__(
            "Outra importação estava em andamento e esta não foi salva. "
            "Espere alguns segundos e confirme de novo: nada será duplicado."
        )


@dataclass(frozen=True)
class PreviewRow:
    index: int  # posição da linha no arquivo (0-based, sem o cabeçalho)
    parsed: ParsedTransaction
    effective_date: date
    dedup_hash: str
    category_id: str | None
    status: str  # "new" | "duplicate"


@dataclass(frozen=True)
class ImportPreview:
    format: str
    rows: list[PreviewRow]
    warnings: list[str]


@dataclass(frozen=True)
class ImportResult:
    log: ImportLog | None  # None quando não havia nada novo para salvar
    imported: int
    skipped_duplicates: int
    warnings: list[str]


def build_preview(session: Session, account: Account, content: bytes) -> ImportPreview:
    """Lê o arquivo e mostra o que seria importado. Não grava nada."""
    fmt, parsed_rows = parse_file(content)
    if FORMAT_ACCOUNT_TYPE[fmt] != account.type:
        raise ImportFileError("O formato do arquivo não corresponde ao tipo da conta escolhida.")

    hashes = build_dedup_hashes(account.id, parsed_rows)
    existing = set(
        session.scalars(
            select(Transaction.dedup_hash).where(
                Transaction.account_id == account.id, Transaction.dedup_hash.in_(hashes)
            )
        )
    )
    rule_set = load_rule_set(session)

    rows = []
    for index, (parsed, dedup_hash) in enumerate(zip(parsed_rows, hashes, strict=True)):
        suggestion = categorize(
            RuleInput(parsed.description, parsed.amount, parsed.bank_type or ""),
            account_type=account.type,
            bill_payment=parsed.is_bill_payment,
            rule_set=rule_set,
        )
        rows.append(
            PreviewRow(
                index=index,
                parsed=parsed,
                effective_date=effective_date_for(
                    account.type, parsed.date, account.closing_day, account.due_day
                ),
                dedup_hash=dedup_hash,
                category_id=suggestion.category_id,
                status="duplicate" if dedup_hash in existing else "new",
            )
        )
    return ImportPreview(format=fmt, rows=rows, warnings=rule_set.warnings)


def confirm_import(
    session: Session,
    account: Account,
    filename: str,
    content: bytes,
    category_overrides: Mapping[int, uuid.UUID],
) -> ImportResult:
    """Salva as linhas novas (tudo ou nada) e registra o lote em ImportLog.

    Se outra requisição gravar o mesmo arquivo no meio do caminho, o banco recusa a duplicata
    (`uq_transactions_account_dedup`). Aí desfazemos tudo e tentamos mais uma vez: a nova prévia
    já enxerga os lançamentos da outra requisição e os pula como duplicados.
    """
    account_id = account.id
    for _attempt in range(2):
        try:
            return _save_import(session, account, filename, content, category_overrides)
        except IntegrityError:
            session.rollback()
        except OperationalError as error:
            session.rollback()
            if "locked" not in str(error.orig):  # SQLite ocupado por outra gravação
                raise
        account = session.get(Account, account_id)
        if account is None:
            raise LookupError("Conta não encontrada.")
    raise ImportConflictError


def _save_import(
    session: Session,
    account: Account,
    filename: str,
    content: bytes,
    category_overrides: Mapping[int, uuid.UUID],
) -> ImportResult:
    preview = build_preview(session, account, content)
    _check_overrides(session, preview, category_overrides)

    new_rows = [row for row in preview.rows if row.status == "new"]
    skipped = len(preview.rows) - len(new_rows)
    if not new_rows:
        return ImportResult(
            log=None, imported=0, skipped_duplicates=skipped, warnings=preview.warnings
        )

    log = ImportLog(
        account_id=account.id,
        filename=filename[:255],  # tamanho da coluna: o Postgres recusa nomes maiores
        format=preview.format,
        transaction_count=len(new_rows),
        total_credit=sum((r.parsed.amount for r in new_rows if r.parsed.amount > 0), Decimal(0)),
        total_debit=sum((-r.parsed.amount for r in new_rows if r.parsed.amount < 0), Decimal(0)),
    )
    session.add(log)
    session.flush()  # gera log.id

    kinds = {cid: kind for cid, kind in session.execute(select(Category.id, Category.kind))}
    for row in new_rows:
        chosen = category_overrides.get(row.index)
        parsed = row.parsed
        category_id = chosen or (uuid.UUID(row.category_id) if row.category_id else None)
        session.add(
            Transaction(
                account_id=account.id,
                category_id=category_id,
                description=parsed.description,
                amount=parsed.amount,
                date=parsed.date,
                effective_date=row.effective_date,
                type=parsed.type,
                source="csv",
                raw_data=parsed.raw_data,
                bank_type=parsed.bank_type,
                external_id=parsed.external_id,
                import_id=log.id,
                installment_number=parsed.installment_number,
                total_installments=parsed.total_installments,
                category_chosen_by_user=chosen is not None,
                # O que vale é a categoria final, já com a correção feita na prévia.
                exclude_from_reports=is_excluded_from_reports(
                    kinds.get(category_id), bill_payment=parsed.is_bill_payment
                ),
                dedup_hash=row.dedup_hash,
            )
        )
    session.commit()
    return ImportResult(
        log=log,
        imported=len(new_rows),
        skipped_duplicates=skipped,
        warnings=preview.warnings,
    )


def undo_import(session: Session, import_id: uuid.UUID) -> int:
    """Desfaz o lote inteiro: apaga as transações do import_id e o próprio log."""
    log = session.get(ImportLog, import_id)
    if log is None:
        raise LookupError("Importação não encontrada.")
    unlink_pairs_of_import(session, import_id)
    removed = session.execute(
        delete(Transaction).where(Transaction.import_id == import_id)
    ).rowcount
    session.delete(log)
    session.commit()
    return removed


def _check_overrides(
    session: Session, preview: ImportPreview, overrides: Mapping[int, uuid.UUID]
) -> None:
    valid_ids = set(session.scalars(select(Category.id)))
    for index, category_id in overrides.items():
        if not 0 <= index < len(preview.rows):
            raise ImportFileError("Correção de categoria aponta para uma linha inexistente.")
        if category_id not in valid_ids:
            raise ImportFileError("Correção de categoria usa uma categoria inexistente.")
