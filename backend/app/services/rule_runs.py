"""Reaplica as regras atuais aos lançamentos já importados: prévia, aplicar e desfazer.

Corrigir ou criar uma regra só muda as próximas importações. Aqui o histórico acompanha, com três
garantias: nada muda sem passar pela prévia, o que o usuário escolheu à mão nunca é tocado, e cada
aplicação pode ser desfeita.
"""

import uuid
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Account, Category, RuleRun, RuleRunChange, Transaction
from app.schemas.rule_run import (
    ProposedChangeRead,
    RuleChangeChoice,
    RuleRunPreviewRead,
    RuleRunRead,
    RuleRunUndoRead,
)
from app.services.categorization import categorize, load_rule_set
from app.services.clock import SAO_PAULO, as_utc
from app.services.reports_scope import is_bill_payment, is_excluded_from_reports
from app.services.rule_engine import RuleInput
from app.services.write_locks import lock_rule_run, lock_transactions


class StalePreviewError(Exception):
    """Algo mudou entre a prévia e a confirmação. Nada foi salvo."""

    def __init__(self) -> None:
        super().__init__(
            "Os lançamentos ou as regras mudaram depois desta prévia. "
            "Gere a prévia de novo: nada foi alterado."
        )


class NewerRunError(Exception):
    """Uma aplicação mais nova mexeu nos mesmos lançamentos: ela precisa ser desfeita antes."""

    def __init__(self, newer_created_at: datetime) -> None:
        when = as_utc(newer_created_at).astimezone(SAO_PAULO).strftime("%d/%m/%Y às %H:%M")
        super().__init__(
            f"Desfaça antes a aplicação de {when}: ela é mais nova e mexeu nos mesmos "
            "lançamentos. Nada foi alterado."
        )


def preview_run(session: Session) -> RuleRunPreviewRead:
    """O que mudaria se as regras de hoje valessem para todo o histórico. Não grava nada."""
    rule_set = load_rule_set(session)
    rule_names = {rule.id: rule.name for rule in rule_set.rules}
    account_types = {a.id: a.type for a in session.scalars(select(Account))}

    changes: list[ProposedChangeRead] = []
    protected = 0
    query = select(Transaction).order_by(Transaction.date.desc(), Transaction.id)
    for transaction in session.scalars(query):
        result = categorize(
            RuleInput(transaction.description, transaction.amount, transaction.bank_type or ""),
            account_type=account_types[transaction.account_id],
            bill_payment=is_bill_payment(transaction.description, transaction.bank_type),
            rule_set=rule_set,
        )
        if result.category_id is None or uuid.UUID(result.category_id) == transaction.category_id:
            continue
        if transaction.category_chosen_by_user:
            protected += 1
            continue
        changes.append(
            ProposedChangeRead(
                transaction_id=transaction.id,
                from_category_id=transaction.category_id,
                to_category_id=uuid.UUID(result.category_id),
                date=transaction.date,
                description=transaction.description,
                bank_type=transaction.bank_type,
                amount=transaction.amount,
                rule_name=rule_names.get(result.rule_id) if result.rule_id else None,
                origin_known=transaction.category_chosen_by_user is not None,
            )
        )
    return RuleRunPreviewRead(changes=changes, protected=protected, warnings=rule_set.warnings)


def apply_run(session: Session, choices: Sequence[RuleChangeChoice]) -> RuleRunRead:
    """Aplica as mudanças escolhidas na prévia (tudo ou nada) e guarda como desfazer."""
    chosen_ids = {choice.transaction_id for choice in choices}
    # Antes de ler: uma escolha feita à mão no meio do caminho espera, ou já aparece aqui.
    lock_transactions(session, chosen_ids)
    locked = session.scalars(select(Transaction).where(Transaction.id.in_(chosen_ids)))
    transactions = {transaction.id: transaction for transaction in locked}

    # Refaz a conta agora: cada escolha precisa continuar sendo exatamente o que as regras dizem.
    current = {
        (c.transaction_id, c.from_category_id, c.to_category_id)
        for c in preview_run(session).changes
    }
    wanted = {(c.transaction_id, c.from_category_id, c.to_category_id) for c in choices}
    if not wanted <= current or len(chosen_ids) != len(wanted):
        session.rollback()
        raise StalePreviewError

    kinds = {cid: kind for cid, kind in session.execute(select(Category.id, Category.kind))}
    run = RuleRun()
    for transaction_id, old_category_id, new_category_id in wanted:
        transaction = transactions[transaction_id]
        run.changes.append(
            RuleRunChange(
                transaction_id=transaction_id,
                old_category_id=old_category_id,
                new_category_id=new_category_id,
                old_exclude_from_reports=transaction.exclude_from_reports,
                old_chosen_by_user=transaction.category_chosen_by_user,
            )
        )
        transaction.category_id = new_category_id
        transaction.category_chosen_by_user = False
        transaction.exclude_from_reports = is_excluded_from_reports(
            kinds.get(new_category_id),
            bill_payment=is_bill_payment(transaction.description, transaction.bank_type),
        )
    session.add(run)
    session.commit()
    return RuleRunRead(id=run.id, created_at=run.created_at, changed=len(wanted))


def list_runs(session: Session) -> list[RuleRunRead]:
    """Aplicações que ainda têm o que desfazer (as de importações desfeitas ficam vazias)."""
    query = (
        select(RuleRun.id, RuleRun.created_at, func.count())
        .join(RuleRunChange, RuleRunChange.run_id == RuleRun.id)
        .group_by(RuleRun.id, RuleRun.created_at)
        .order_by(RuleRun.created_at.desc())
    )
    return [
        RuleRunRead(id=run_id, created_at=created_at, changed=changed)
        for run_id, created_at, changed in session.execute(query)
    ]


def undo_run(session: Session, run_id: uuid.UUID) -> RuleRunUndoRead:
    """Volta cada lançamento a como estava, exceto os que mudaram de novo depois."""
    # Reservada antes de ler: um segundo "desfazer" espera e então já não a encontra.
    if not lock_rule_run(session, run_id):
        raise LookupError("Aplicação de regras não encontrada.")
    run = session.get_one(RuleRun, run_id)
    lock_transactions(
        session,
        select(RuleRunChange.transaction_id).where(RuleRunChange.run_id == run_id),
    )
    # Desfazer fora de ordem gravaria por cima do que a aplicação mais nova decidiu. Olhar só a
    # categoria atual não basta: a mais nova pode ter voltado à mesma categoria desta.
    newer = _newest_overlapping_run(session, run)
    if newer is not None:
        raise NewerRunError(newer.created_at)
    restored = skipped = 0
    for change in run.changes:
        transaction = session.get_one(Transaction, change.transaction_id)
        changed_again = (
            transaction.category_id != change.new_category_id or transaction.category_chosen_by_user
        )
        if changed_again:
            skipped += 1
            continue
        transaction.category_id = change.old_category_id
        transaction.exclude_from_reports = change.old_exclude_from_reports
        transaction.category_chosen_by_user = change.old_chosen_by_user
        restored += 1
    session.delete(run)
    session.commit()
    return RuleRunUndoRead(restored=restored, skipped=skipped)


def _newest_overlapping_run(session: Session, run: RuleRun) -> RuleRun | None:
    """A aplicação mais nova, ainda não desfeita, que mudou algum lançamento desta."""
    own_transactions = select(RuleRunChange.transaction_id).where(RuleRunChange.run_id == run.id)
    query = (
        select(RuleRun)
        .join(RuleRunChange, RuleRunChange.run_id == RuleRun.id)
        .where(
            RuleRun.created_at > run.created_at,
            RuleRunChange.transaction_id.in_(own_transactions),
        )
        .order_by(RuleRun.created_at.desc())
        .limit(1)
    )
    return session.scalar(query)
