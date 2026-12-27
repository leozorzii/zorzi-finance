"""Metas: limite por categoria (semana ou mês), limite do total do mês e meta de aporte.

Regras:
- o valor de um período é o da versão com o maior `starts_on` até o começo do período, então mudar
  a meta não reescreve o passado;
- semana é a do calendário, de segunda a domingo;
- o realizado dos limites é o gasto líquido do dashboard (pela data da compra, com reembolsos);
- o realizado do aporte é aplicação menos resgate nas categorias de investimento.

Nada é guardado pronto: o realizado é calculado na leitura, então corrigir um lançamento antigo
já corrige o histórico.
"""

import calendar
import uuid
from collections.abc import Sequence
from datetime import date, timedelta
from decimal import ROUND_DOWN, Decimal

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models import Category, Goal, GoalVersion, Transaction
from app.schemas.goal import (
    GoalCategoryRead,
    GoalProgressRead,
    GoalRead,
    GoalsRead,
    GoalVersionRead,
)
from app.services.clock import today_in_sao_paulo
from app.services.dashboard import load_net_spending, selected_banks
from app.services.reports_scope import is_bill_payment

HISTORY_PERIODS = 6
ZERO = Decimal("0.00")
# (dia, categoria, valor)
Movement = tuple[date, str, Decimal]


class GoalError(Exception):
    """A meta pedida não é válida. A mensagem é para o usuário."""


class GoalExistsError(GoalError):
    def __init__(self) -> None:
        super().__init__("Essa meta já existe. Edite o valor dela.")


# --- Funções puras ----------------------------------------------------------------------------


def limit_status(spent: Decimal, limit: Decimal) -> str:
    """ok abaixo de 80%; warning de 80% a 100%; over acima. Compara sem dividir nem arredondar."""
    if spent * 100 < limit * 80:
        return "ok"
    return "warning" if spent <= limit else "over"


def saving_status(saved: Decimal, target: Decimal) -> str:
    """No aporte, chegar a 100% é o bom resultado."""
    return "reached" if saved >= target else "pending"


def percent_of(actual: Decimal, target: Decimal) -> str:
    """Arredonda para baixo: 79,99% não pode aparecer como 80% com o estado "ok"."""
    return str((actual * 100 / target).quantize(Decimal("0.1"), ROUND_DOWN))


def period_start(day: date, period: str) -> date:
    return day - timedelta(days=day.weekday()) if period == "week" else day.replace(day=1)


def period_end(start: date, period: str) -> date:
    if period == "week":
        return start + timedelta(days=6)
    return start.replace(day=calendar.monthrange(start.year, start.month)[1])


def previous_start(start: date, period: str) -> date:
    return period_start(start - timedelta(days=1), period)


def reference_start(period: str, year: int, month: int, today: date) -> date:
    """O período mostrado em destaque quando se escolhe um mês.

    Mês atual: o período de hoje (a semana pode ter começado no mês anterior). Semana de outro mês:
    ela pertence ao mês da sua segunda-feira; vale a última do mês passado ou a primeira do futuro.
    """
    first = date(year, month, 1)
    if period == "month":
        return first
    if (year, month) == (today.year, today.month):
        return period_start(today, period)
    if first < today:
        return period_start(period_end(first, "month"), period)
    return first + timedelta(days=(7 - first.weekday()) % 7)


def target_for(versions: Sequence[GoalVersion], start: date) -> Decimal | None:
    """`versions` em ordem de `starts_on`. None = a meta não vale nesse período."""
    amount = None
    for version in versions:
        if version.starts_on > start:
            break
        amount = version.amount
    return amount


def is_ended(goal: Goal, today: date) -> bool:
    """Encerrada = não vale no período de hoje e não tem valor em nenhum período futuro.

    Olhar só a última versão não serve: o plano anual termina numa versão vazia, e a meta pareceria
    encerrada o ano inteiro.
    """
    start = period_start(today, goal.period)
    return target_for(goal.versions, start) is None and not any(
        version.amount is not None and version.starts_on > start for version in goal.versions
    )


def _progress(
    goal: Goal, start: date, movements: Sequence[Movement], today: date
) -> GoalProgressRead | None:
    target = target_for(goal.versions, start)
    if target is None:
        return None
    end = period_end(start, goal.period)
    category = str(goal.category_id) if goal.category_id else None
    actual = sum(
        (
            amount
            for day, category_id, amount in movements
            if start <= day <= end and category in (None, category_id)
        ),
        ZERO,
    )
    status = saving_status if goal.kind == "saving" else limit_status
    return GoalProgressRead(
        start=start,
        end=end,
        target=target,
        actual=actual,
        remaining=target - actual,
        percent=percent_of(actual, target),
        status=status(actual, target),
        closed=end < today,
    )


# --- Consulta ---------------------------------------------------------------------------------


def _spending(session: Session, today: date) -> list[Movement]:
    """Gasto líquido pelas mesmas funções do dashboard."""
    rows = load_net_spending(
        session, basis="date", banks=selected_banks(session, "all"), until=today
    )
    return [(row.day, row.category_id, row.amount) for row in rows]


def _invested(session: Session, today: date) -> list[Movement]:
    """Aplicações contam a favor e resgates contra.

    Esses lançamentos ficam fora dos relatórios, por isso não dá para usar a consulta de gastos.
    Pagamento de fatura não é aporte, mesmo que o usuário o ponha numa categoria de investimento.
    A soma é feita aqui, em `Decimal`: o SQLite somaria `NUMERIC` como float.
    """
    query = (
        select(Transaction.date, Transaction.amount, Transaction.description, Transaction.bank_type)
        .join(Category, Category.id == Transaction.category_id)
        .where(Category.kind == "investment", Transaction.date <= today)
    )
    return [
        (day, "", -amount)
        for day, amount, description, bank_type in session.execute(query)
        if not is_bill_payment(description, bank_type)
    ]


def list_goals(session: Session, *, year: int, month: int, today: date) -> GoalsRead:
    goals = session.scalars(select(Goal).options(selectinload(Goal.versions))).all()
    categories = {c.id: c for c in session.scalars(select(Category))}
    spending = _spending(session, today) if goals else []
    invested = _invested(session, today) if goals else []

    result = []
    for goal in goals:
        movements = invested if goal.kind == "saving" else spending
        start = reference_start(goal.period, year, month, today)
        current = _progress(goal, start, movements, today)
        history = []
        for _ in range(HISTORY_PERIODS):
            start = previous_start(start, goal.period)
            progress = _progress(goal, start, movements, today)
            # Vendo um mês futuro, o período de hoje não entra: ainda não dá para saber o resultado.
            if progress and progress.closed:
                history.append(progress)
        ended = is_ended(goal, today)
        # Encerrada sem passado para mostrar neste mês: some da lista.
        if ended and not current and not history:
            continue
        category = categories.get(goal.category_id)
        result.append(
            GoalRead(
                id=goal.id,
                kind=goal.kind,
                period=goal.period,
                category=GoalCategoryRead(id=category.id, name=category.name, color=category.color)
                if category
                else None,
                ended=ended,
                current=current,
                history=history,
                this_period=period_start(today, goal.period),
                versions=[
                    GoalVersionRead(starts_on=v.starts_on, amount=v.amount) for v in goal.versions
                ],
            )
        )
    order = {"total": 0, "saving": 1, "category": 2}
    result.sort(key=lambda g: (order[g.kind], g.category.name if g.category else "", g.period))
    return GoalsRead(month=f"{year}-{month:02d}", goals=result)


# --- Gravação ---------------------------------------------------------------------------------


def scope_of(kind: str, period: str, category_id: uuid.UUID | None) -> str:
    return f"{kind}:{period}:{category_id or ''}"


def find_goal(
    session: Session, kind: str, period: str, category_id: uuid.UUID | None
) -> Goal | None:
    return session.scalar(select(Goal).where(Goal.scope == scope_of(kind, period, category_id)))


def is_scope_taken(error: IntegrityError) -> bool:
    """Outra gravação criou a mesma meta (`goals.scope` é único nos dois bancos)."""
    return "scope" in str(error.orig)


def lock_goal(session: Session, goal_id: uuid.UUID) -> Goal | None:
    """A meta, reservada para esta gravação até o commit. `None` se ela não existe (mais).

    A escrita que não muda nada vem antes da leitura: outra gravação na mesma meta, como desfazer um
    plano, espera por esta ou esta por ela, tanto no SQLite quanto no Postgres.
    """
    found = session.execute(update(Goal).where(Goal.id == goal_id).values(kind=Goal.kind)).rowcount
    return session.get(Goal, goal_id) if found else None


def set_amount(goal: Goal, amount: Decimal | None, start: date) -> None:
    """A partir de `start` vale `amount`: versões posteriores deixam de existir."""
    start = period_start(start, goal.period)
    same = next((v for v in goal.versions if v.starts_on == start), None)
    goal.versions[:] = [v for v in goal.versions if v.starts_on <= start]
    if same:
        same.amount = amount
    else:
        goal.versions.append(GoalVersion(starts_on=start, amount=amount))


def _check_goal(session: Session, kind: str, period: str, category_id: uuid.UUID | None) -> None:
    if kind != "category" and period != "month":
        raise GoalError("O total do mês e o aporte só têm meta mensal.")
    if (kind == "category") != (category_id is not None):
        raise GoalError("Só a meta por categoria tem categoria, e ela é obrigatória.")
    if category_id is not None:
        category = session.get(Category, category_id)
        if category is None or category.kind != "expense":
            raise GoalError("Escolha uma categoria de gasto.")


def new_goal(session: Session, *, kind: str, period: str, category_id: uuid.UUID | None) -> Goal:
    """Confere e monta a meta na sessão, ainda sem valor e **sem confirmar** a transação.

    Quem chama decide quando confirmar: `create_goal` confirma uma meta, e a importação do plano
    anual confirma todas de uma vez, para valer tudo ou nada.
    """
    _check_goal(session, kind, period, category_id)
    goal = Goal(
        scope=scope_of(kind, period, category_id),
        kind=kind,
        period=period,
        category_id=category_id,
    )
    session.add(goal)
    return goal


def create_goal(
    session: Session,
    *,
    kind: str,
    period: str,
    category_id: uuid.UUID | None,
    amount: Decimal,
    starts_on: date,
    today: date | None = None,
) -> Goal:
    """Cria a meta, ou volta com uma que tinha sido encerrada (mantendo o histórico)."""
    today = today or today_in_sao_paulo()
    _check_goal(session, kind, period, category_id)
    goal = find_goal(session, kind, period, category_id)
    if goal is not None:
        goal = lock_goal(session, goal.id)
    if goal is None:
        goal = new_goal(session, kind=kind, period=period, category_id=category_id)
    elif not is_ended(goal, today):
        raise GoalExistsError
    set_amount(goal, amount, starts_on)
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        if is_scope_taken(error):
            raise GoalExistsError from None
        raise
    return goal
