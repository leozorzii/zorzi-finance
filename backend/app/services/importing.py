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
from app.importers.detect import NUBANK_CARD, NUBANK_STATEMENT, parse_file
from app.models import Account, Category, ImportLog, Rule, Transaction
from app.models.category import EXCLUDED_KINDS
from app.seed import FALLBACK_CATEGORY, INCOME_CATEGORY, TRANSFER_CATEGORY
from app.services.card_cycle import effective_date_for
from app.services.dedup import build_dedup_hashes
from app.services.rule_engine import RuleInput, RuleSpec, apply_rules

# Qual tipo de conta aceita cada formato de arquivo.
FORMAT_ACCOUNT_TYPE = {NUBANK_CARD: "credit_card", NUBANK_STATEMENT: "checking"}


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
    category_ids = {
        name: str(cid) for cid, name in session.execute(select(Category.id, Category.name))
    }

    rows = []
    for index, (parsed, dedup_hash) in enumerate(zip(parsed_rows, hashes, strict=True)):
        category_id, needs_review = _categorize(parsed, account, rules, category_ids)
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


def _categorize(
    parsed: ParsedTransaction,
    account: Account,
    rules: list[RuleSpec],
    category_ids: dict[str, str],
) -> tuple[str | None, bool]:
    """Devolve (categoria, precisa de revisão) de um lançamento."""
    if parsed.is_bill_payment:
        # Pagamento de fatura é movimento entre contas do próprio usuário: nunca é gasto.
        return category_ids.get(TRANSFER_CATEGORY), False
    result = apply_rules(
        RuleInput(parsed.description, parsed.amount, parsed.bank_type or ""), rules
    )
    if result.category_id is not None:
        return result.category_id, result.needs_review
    if account.type == "checking" and parsed.amount > 0:
        # Entrada em conta corrente sem regra (salário, Pix recebido): conta como renda.
        return category_ids.get(INCOME_CATEGORY), False
    return category_ids.get(FALLBACK_CATEGORY), True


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
                # Fora dos relatórios: pagamento de fatura e categorias de transferência,
                # investimento ou "a confirmar" (o que vale é a categoria final, já com a correção).
                exclude_from_reports=parsed.is_bill_payment
                or kinds.get(category_id) in EXCLUDED_KINDS,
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
