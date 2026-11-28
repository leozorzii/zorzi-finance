"""Categorias e regras iniciais. Idempotente: pode rodar a cada inicialização."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule

FALLBACK_CATEGORY = "Outros"

DEFAULT_CATEGORIES = ["Transporte por app", "Barbearia", "Assinaturas", FALLBACK_CATEGORY]

# (nome da regra, padrão regex, categoria, prioridade)
DEFAULT_RULES = [
    ("Apps de transporte", "uber|^99", "Transporte por app", 10),
    ("Barbearia", "barb", "Barbearia", 20),
    ("Assinaturas", "spotify|netflix|youtube|disney|deezer", "Assinaturas", 30),
]


def seed_defaults(session: Session) -> None:
    categories = {c.name: c for c in session.scalars(select(Category))}
    for name in DEFAULT_CATEGORIES:
        if name not in categories:
            categories[name] = Category(name=name)
            session.add(categories[name])
    session.flush()

    existing_rules = set(session.scalars(select(Rule.name)))
    for name, pattern, category_name, priority in DEFAULT_RULES:
        if name in existing_rules:
            continue
        session.add(
            Rule(
                name=name,
                priority=priority,
                conditions=[{"field": "description", "op": "regex", "value": pattern}],
                actions={"set_category": str(categories[category_name].id)},
            )
        )
    session.commit()
