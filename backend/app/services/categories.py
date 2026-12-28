"""Cadastro de categorias. Só nome e cor mudam; excluir, só o que nada usa."""

import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Category, FixedExpense, Goal, Rule, RuleRunChange, Transaction
from app.services.text import normalize_text


class CategoryConflictError(Exception):
    """O pedido é válido, mas bate com o que já existe."""


def create_category(session: Session, name: str, color: str) -> Category:
    _check_name_is_free(session, name)
    category = Category(name=name, color=color, kind="expense")
    session.add(category)
    _commit(session, _taken(name))
    return category


def update_category(
    session: Session, category: Category, name: str | None, color: str | None
) -> Category:
    if name is not None:
        _check_name_is_free(session, name, own_id=category.id)
        category.name = name
    if color is not None:
        category.color = color
    _commit(session, _taken(name))
    return category


def delete_category(session: Session, category: Category) -> None:
    """Nada é apagado nem recategorizado junto: categoria em uso fica."""
    if category.is_default:
        raise CategoryConflictError(
            "Esta é uma categoria padrão do app: dá para renomear e trocar a cor, mas não excluir."
        )
    used = _uses(session, category.id)
    if used:
        raise CategoryConflictError(
            f"Não dá para excluir: a categoria é usada em {', '.join(used)}. Nada foi alterado."
        )
    session.delete(category)
    _commit(session, "Não dá para excluir: a categoria acabou de ser usada.")


def _uses(session: Session, category_id: uuid.UUID) -> list[str]:
    def count(model: type, *conditions) -> int:
        return session.scalar(select(func.count()).select_from(model).where(*conditions)) or 0

    # A categoria de uma regra fica dentro do JSON, sem chave estrangeira. Regra excluída não conta.
    rules = session.scalars(select(Rule.actions).where(Rule.deleted_at.is_(None)))
    changed = or_(
        RuleRunChange.old_category_id == category_id, RuleRunChange.new_category_id == category_id
    )
    counts = (
        (count(Transaction, Transaction.category_id == category_id), "lançamento(s)"),
        (sum((a or {}).get("set_category") == str(category_id) for a in rules), "regra(s)"),
        (count(Goal, Goal.category_id == category_id), "meta(s), contando as encerradas"),
        (count(FixedExpense, FixedExpense.category_id == category_id), "gasto(s) fixo(s)"),
        (count(RuleRunChange, changed), "registro(s) de reaplicação de regras"),
    )
    return [f"{total} {what}" for total, what in counts if total]


def _taken(name: str | None) -> str:
    return f'Já existe uma categoria chamada "{name}" (acentos e maiúsculas não contam).'


def _check_name_is_free(session: Session, name: str, own_id: uuid.UUID | None = None) -> None:
    query = select(Category.id).where(Category.name_key == normalize_text(name))
    if session.scalar(query) not in (None, own_id):
        raise CategoryConflictError(_taken(name))


def _commit(session: Session, conflict: str) -> None:
    """O banco tem a última palavra quando dois pedidos chegam juntos."""
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise CategoryConflictError(conflict) from None
