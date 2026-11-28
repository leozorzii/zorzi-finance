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
from sqlalchemy.orm import Session

from app.importers.base import ImportFileError, ParsedTransaction
from app.importers.detect import NUBANK_CARD, parse_file
from app.models import Account, Category, ImportLog, Rule, Transaction
from app.seed import FALLBACK_CATEGORY
from app.services.card_cycle import effective_date_for
from app.services.dedup import build_dedup_hashes
from app.services.rule_engine import RuleInput, RuleSpec, apply_rules

# Qual tipo de conta aceita cada formato de arquivo.
FORMAT_ACCOUNT_TYPE = {NUBANK_CARD: "credit_card"}


@dataclass(frozen=True)
class PreviewRow:
    index: int  # posição da linha no arquivo (0-based, sem o cabeçalho)
    parsed: ParsedTransaction
    effective_date: date
    dedup_hash: str
    category_id: str | None
    needs_review: bool  # nenhuma regra bateu: foi para "Outros" e precisa de revisão
    status: str  # "new" | "duplicate"


@dataclass(frozen=True)
class ImportPreview:
    format: str
    rows: list[PreviewRow]


@dataclass(frozen=True)
class ImportResult:
    log: ImportLog | None  # None quando não havia nada novo para salvar
    imported: int
    skipped_duplicates: int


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
    rules = _load_rules(session)
    fallback_id = session.scalars(
        select(Category.id).where(Category.name == FALLBACK_CATEGORY)
    ).first()

    rows = []
    for index, (parsed, dedup_hash) in enumerate(zip(parsed_rows, hashes, strict=True)):
        category_id, needs_review = None, False
        if not parsed.is_bill_payment:
            result = apply_rules(RuleInput(parsed.description, parsed.amount), rules)
            category_id = result.category_id
            if category_id is None:
                category_id = str(fallback_id) if fallback_id else None
                needs_review = True
        rows.append(
            PreviewRow(
                index=index,
                parsed=parsed,
                effective_date=effective_date_for(
                    account.type, parsed.date, account.closing_day, account.due_day
                ),
                dedup_hash=dedup_hash,
                category_id=category_id,
                needs_review=needs_review,
                status="duplicate" if dedup_hash in existing else "new",
            )
        )
    return ImportPreview(format=fmt, rows=rows)


def confirm_import(
    session: Session,
    account: Account,
    filename: str,
    content: bytes,
    category_overrides: Mapping[int, uuid.UUID],
) -> ImportResult:
    """Salva as linhas novas (tudo ou nada) e registra o lote em ImportLog."""
    preview = build_preview(session, account, content)
    _check_overrides(session, preview, category_overrides)

    new_rows = [row for row in preview.rows if row.status == "new"]
    skipped = len(preview.rows) - len(new_rows)
    if not new_rows:
        return ImportResult(log=None, imported=0, skipped_duplicates=skipped)

    log = ImportLog(
        account_id=account.id,
        filename=filename,
        format=preview.format,
        transaction_count=len(new_rows),
        total_credit=sum((r.parsed.amount for r in new_rows if r.parsed.amount > 0), Decimal(0)),
        total_debit=sum((-r.parsed.amount for r in new_rows if r.parsed.amount < 0), Decimal(0)),
    )
    session.add(log)
    session.flush()  # gera log.id

    for row in new_rows:
        chosen = category_overrides.get(row.index)
        parsed = row.parsed
        session.add(
            Transaction(
                account_id=account.id,
                category_id=chosen or (uuid.UUID(row.category_id) if row.category_id else None),
                description=parsed.description,
                amount=parsed.amount,
                date=parsed.date,
                effective_date=row.effective_date,
                type=parsed.type,
                source="csv",
                raw_data=parsed.raw_data,
                import_id=log.id,
                installment_number=parsed.installment_number,
                total_installments=parsed.total_installments,
                exclude_from_reports=parsed.is_bill_payment,  # pagamento de fatura não é gasto
                dedup_hash=row.dedup_hash,
            )
        )
    session.commit()
    return ImportResult(log=log, imported=len(new_rows), skipped_duplicates=skipped)


def undo_import(session: Session, import_id: uuid.UUID) -> int:
    """Desfaz o lote inteiro: apaga as transações do import_id e o próprio log."""
    log = session.get(ImportLog, import_id)
    if log is None:
        raise LookupError("Importação não encontrada.")
    removed = session.execute(
        delete(Transaction).where(Transaction.import_id == import_id)
    ).rowcount
    session.delete(log)
    session.commit()
    return removed


def _load_rules(session: Session) -> list[RuleSpec]:
    return [
        RuleSpec(
            id=str(rule.id),
            priority=rule.priority,
            conditions=rule.conditions,
            actions=rule.actions,
            is_active=rule.is_active,
        )
        for rule in session.scalars(select(Rule).where(Rule.is_active))
    ]


def _check_overrides(
    session: Session, preview: ImportPreview, overrides: Mapping[int, uuid.UUID]
) -> None:
    valid_ids = set(session.scalars(select(Category.id)))
    for index, category_id in overrides.items():
        if not 0 <= index < len(preview.rows):
            raise ImportFileError("Correção de categoria aponta para uma linha inexistente.")
        if category_id not in valid_ids:
            raise ImportFileError("Correção de categoria usa uma categoria inexistente.")
