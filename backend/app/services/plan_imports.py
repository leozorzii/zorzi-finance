"""Importa o plano anual da planilha como metas: prévia, confirmação e desfazer.

planilha -> linhas -> destino de cada linha -> soma por destino e mês -> versões de cada meta

A prévia e a confirmação usam a mesma soma (`allocate`): o que a tela mostra é o que será gravado.
"""

import uuid
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError, OperationalError
from sqlalchemy.orm import Session, selectinload

from app.importers.annual_plan import AnnualPlan, read_annual_plan
from app.models import Category, Goal, GoalVersion, PlanImport, PlanImportGoal
from app.services import goals as goals_service

SAVING = "saving"
SKIP = "skip"
# Uma categoria de gasto, o aporte ou "não importar".
Destination = uuid.UUID | str
Choices = Mapping[int, Destination]  # número da linha na planilha -> destino
Months = tuple[Decimal, ...]  # janeiro a dezembro

_NOTHING: Months = (Decimal("0.00"),) * 12


class PlanChoiceError(Exception):
    """As escolhas não servem para esta planilha. A mensagem é para o usuário."""


class DatabaseBusyError(Exception):
    """O SQLite desistiu de esperar outra gravação. Nada foi salvo."""

    def __init__(self) -> None:
        super().__init__("O app está ocupado com outra gravação. Nada mudou. Tente de novo.")


class PlanConflictError(Exception):
    """Um dos destinos já tem meta. Nada foi salvo."""

    def __init__(self) -> None:
        super().__init__(
            "Um dos destinos já tem uma meta mensal, e o plano nunca altera uma meta existente. "
            "Nada foi salvo. Envie a planilha de novo para ver quais estão bloqueados."
        )


@dataclass(frozen=True)
class Split:
    """Para onde vai o dinheiro do plano, mês a mês."""

    by_goal: dict[Destination, Months]  # só categorias e aporte
    skipped: Months
    pending: Months  # linhas ainda sem destino

    @property
    def limits(self) -> Months:
        return _add(*(m for key, m in self.by_goal.items() if key != SAVING))

    @property
    def saving(self) -> Months:
        return self.by_goal.get(SAVING, _NOTHING)


# --- Funções puras ----------------------------------------------------------------------------


def _add(*parts: Months) -> Months:
    return tuple(sum(month, Decimal("0.00")) for month in zip(_NOTHING, *parts, strict=True))


def allocate(plan: AnnualPlan, choices: Choices) -> Split:
    """Soma as linhas de cada destino. Linha sem escolha vai para `pending`, nunca some."""
    by_goal: dict[Destination, Months] = {}
    skipped = pending = _NOTHING
    for line in plan.lines_with_value:
        destination = choices.get(line.row)
        if destination is None:
            pending = _add(pending, line.amounts)
        elif destination == SKIP:
            skipped = _add(skipped, line.amounts)
        else:
            by_goal[destination] = _add(by_goal.get(destination, _NOTHING), line.amounts)
    return Split(by_goal, skipped, pending)


def versions_for(year: int, amounts: Sequence[Decimal]) -> list[tuple[date, Decimal | None]]:
    """Uma versão por mudança de valor. Mês zerado fica sem meta, e o plano acaba com o ano."""
    months = [(date(year, number, 1), amount or None) for number, amount in enumerate(amounts, 1)]
    months.append((date(year + 1, 1, 1), None))
    versions = []
    current = None  # antes do primeiro valor não há meta, então não há o que encerrar
    for starts_on, amount in months:
        if amount != current:
            versions.append((starts_on, amount))
            current = amount
    return versions


def _snapshot(versions: Collection[tuple[date, Decimal | None]]) -> list[list[str | None]]:
    """A cópia das versões que cabe em JSON (dinheiro como texto)."""
    return [
        [starts_on.isoformat(), None if amount is None else f"{amount:.2f}"]
        for starts_on, amount in sorted(versions, key=lambda version: version[0])
    ]


# --- Prévia e confirmação ---------------------------------------------------------------------


def blocked_destinations(session: Session) -> set[Destination]:
    """Destinos que já têm meta mensal, mesmo encerrada (e então fora da tela Metas)."""
    goals = session.execute(
        select(Goal.kind, Goal.category_id).where(
            Goal.period == "month", Goal.kind.in_(["category", "saving"])
        )
    )
    return {SAVING if kind == "saving" else category_id for kind, category_id in goals}


def preview_plan(session: Session, content: bytes, choices: Choices) -> tuple[AnnualPlan, Split]:
    """Lê a planilha e reparte o que já tem destino. Não grava nada."""
    plan = read_annual_plan(content)
    _check_choices(session, plan, choices)
    return plan, allocate(plan, choices)


def confirm_plan(session: Session, filename: str, content: bytes, choices: Choices) -> PlanImport:
    """Cria uma meta por destino, todas na mesma transação: ou entram todas, ou nenhuma."""
    plan, split = preview_plan(session, content, choices)
    missing = [str(line.row) for line in plan.lines_with_value if line.row not in choices]
    if missing:
        raise PlanChoiceError(f"Escolha um destino para a(s) linha(s) {', '.join(missing)}.")
    if not split.by_goal:
        raise PlanChoiceError("Escolha ao menos um limite ou aporte: não há meta para criar.")
    if blocked_destinations(session) & split.by_goal.keys():
        raise PlanConflictError

    try:
        created = _save(session, filename, plan.year, split)
        session.commit()
    except IntegrityError as error:
        session.rollback()
        # Outra gravação criou a mesma meta. Não adianta procurá-la: ela já pode ter sido desfeita.
        if goals_service.is_scope_taken(error):
            raise PlanConflictError from None
        raise
    except OperationalError as error:
        session.rollback()
        if _is_locked(error):
            raise DatabaseBusyError from None
        raise
    except Exception:
        session.rollback()
        raise
    return created


def _is_locked(error: OperationalError) -> bool:
    return "locked" in str(error.orig)


def _save(session: Session, filename: str, year: int, split: Split) -> PlanImport:
    created = PlanImport(filename=filename[:255], year=year)  # tamanho da coluna
    session.add(created)
    # Em ordem fixa: duas confirmações em ordens inversas travariam uma à outra no Postgres.
    for destination, amounts in sorted(split.by_goal.items(), key=lambda item: str(item[0])):
        is_saving = destination == SAVING
        goal = goals_service.new_goal(
            session,
            kind="saving" if is_saving else "category",
            period="month",
            category_id=None if is_saving else destination,
        )
        versions = versions_for(year, amounts)
        goal.versions = [GoalVersion(starts_on=day, amount=amount) for day, amount in versions]
        session.flush()  # gera goal.id
        created.goals.append(PlanImportGoal(goal_id=goal.id, versions=_snapshot(versions)))
    return created


def _check_choices(session: Session, plan: AnnualPlan, choices: Choices) -> None:
    unknown = choices.keys() - {line.row for line in plan.lines_with_value}
    if unknown:
        raise PlanChoiceError(f"A linha {min(unknown)} não está na prévia desta planilha.")
    categories = {d for d in choices.values() if isinstance(d, uuid.UUID)}
    expenses = set(session.scalars(select(Category.id).where(Category.kind == "expense")))
    if categories - expenses:
        raise PlanChoiceError("Escolha uma categoria de gasto.")


# --- Histórico e desfazer ---------------------------------------------------------------------


def list_plan_imports(session: Session) -> Sequence[PlanImport]:
    return session.scalars(
        select(PlanImport)
        .options(selectinload(PlanImport.goals))
        .order_by(PlanImport.created_at.desc())
    ).all()


def undo_plan(session: Session, plan_import_id: uuid.UUID) -> tuple[int, int]:
    """Apaga as metas criadas e devolve (apagadas, mantidas). As editadas depois ficam."""
    try:
        return _undo(session, plan_import_id)
    except OperationalError as error:
        session.rollback()
        if _is_locked(error):
            raise DatabaseBusyError from None
        raise


def _undo(session: Session, plan_import_id: uuid.UUID) -> tuple[int, int]:
    saved = _saved_versions(session, plan_import_id)
    # Escrever antes de comparar: no SQLite é isto que impede outra gravação no meio do caminho.
    if not session.execute(delete(PlanImport).where(PlanImport.id == plan_import_id)).rowcount:
        session.rollback()
        raise LookupError("Importação não encontrada.")
    current = _lock_versions(session, saved.keys())
    untouched = [goal_id for goal_id, versions in saved.items() if current[goal_id] == versions]
    session.execute(delete(Goal).where(Goal.id.in_(untouched)))
    session.commit()
    return len(untouched), len(saved) - len(untouched)


def _saved_versions(session: Session, plan_import_id: uuid.UUID) -> dict[uuid.UUID, list]:
    rows = session.execute(
        select(PlanImportGoal.goal_id, PlanImportGoal.versions).where(
            PlanImportGoal.plan_import_id == plan_import_id
        )
    )
    return {goal_id: versions for goal_id, versions in rows}


def _lock_versions(session: Session, goal_ids: Collection[uuid.UUID]) -> dict[uuid.UUID, list]:
    """As versões de agora, com as metas travadas até o commit (`FOR UPDATE` no Postgres).

    Sem a trava, uma edição feita entre a comparação e a exclusão seria apagada junto.
    """
    session.execute(select(Goal.id).where(Goal.id.in_(goal_ids)).with_for_update()).all()
    rows = session.execute(
        select(GoalVersion.goal_id, GoalVersion.starts_on, GoalVersion.amount)
        .where(GoalVersion.goal_id.in_(goal_ids))
        .with_for_update()
    )
    versions: dict[uuid.UUID, list] = {goal_id: [] for goal_id in goal_ids}
    for goal_id, starts_on, amount in rows:
        versions[goal_id].append((starts_on, amount))
    return {goal_id: _snapshot(found) for goal_id, found in versions.items()}
