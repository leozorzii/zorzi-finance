"""Categorias e regras iniciais. Idempotente: pode rodar a cada inicialização.

As categorias e regras padrão pertencem ao app: a cada execução o seed cria o que falta e
realinha `kind` e as regras padrão (pelo nome) com as definições abaixo. Para uma regra própria,
crie uma regra nova em vez de editar uma padrão.

Dados pessoais (pessoas conhecidas) não ficam no código: vêm de `data/seed.json`, fora do git:
    {"known_people": ["NOME DA PESSOA", ...]}
"""

import json
import re
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.services.text import normalize_text

FALLBACK_CATEGORY = "Outros"
INCOME_CATEGORY = "Renda"
TRANSFER_CATEGORY = "Transferência interna"
INVESTMENT_CATEGORY = "Investimento"
PENDING_CATEGORY = "A confirmar"

# (nome, kind)
DEFAULT_CATEGORIES = [
    ("Transporte por app", "expense"),
    ("Delivery", "expense"),
    ("Barbearia", "expense"),
    ("Assinaturas", "expense"),
    (FALLBACK_CATEGORY, "expense"),
    (INCOME_CATEGORY, "income"),
    (TRANSFER_CATEGORY, "transfer"),
    ("Repasse", "transfer"),
    (INVESTMENT_CATEGORY, "investment"),
    (PENDING_CATEGORY, "pending"),
]

KNOWN_PEOPLE_RULE = "Pessoas conhecidas (a confirmar)"


def _text(field: str, op: str, value: str) -> dict[str, str]:
    return {"field": field, "op": op, "value": value}


# (nome, condições, categoria, prioridade, vai para revisão?)
# Em `regex`, o padrão é escrito sem acentos: o texto comparado já foi normalizado.
DEFAULT_RULES: list[tuple[str, list[dict[str, str]], str, int, bool]] = [
    (
        "Investimentos (aplicação e resgate)",
        [_text("bank_type", "regex", r"^(APLICACAO|RESGATE) RDB")],
        INVESTMENT_CATEGORY,
        6,
        False,
    ),
    (
        # Boleto ao Banco Inter = provável pagamento da fatura do cartão Inter (transferência
        # interna). Ancorado no tipo e no nome inteiro: o Pix recebido "... - BANCO INTER (0077)"
        # não casa. Fica com selo "Revisar" porque é uma suposição.
        "Boleto ao Banco Inter (fatura do cartão)",
        [
            _text("bank_type", "equals", "Pagamento de boleto efetuado"),
            _text("description", "regex", r"^BANCO INTER S A$"),
        ],
        TRANSFER_CATEGORY,
        7,
        True,
    ),
    (
        "Apps de transporte",
        [_text("description", "regex", r"uber|^99 TECNOLOGIA")],
        "Transporte por app",
        10,
        False,
    ),
    (
        "Delivery",
        [_text("description", "regex", r"^99 FOOD|IFOOD|^IFD\*")],
        "Delivery",
        15,
        False,
    ),
    ("Barbearia", [_text("description", "regex", "barb")], "Barbearia", 20, False),
    (
        "Assinaturas",
        [_text("description", "regex", "spotify|netflix|youtube|disney|deezer")],
        "Assinaturas",
        30,
        False,
    ),
]


def load_known_people(path: Path) -> list[str]:
    """Lê `known_people` do arquivo pessoal. Arquivo ausente = lista vazia."""
    if not path.exists():
        return []
    try:
        data: Any = json.loads(path.read_text(encoding="utf-8"))
        people = data.get("known_people", []) if isinstance(data, dict) else None
        if not isinstance(people, list) or not all(isinstance(p, str) for p in people):
            raise ValueError
    except (ValueError, OSError):
        raise ValueError(
            f'{path.name} inválido: esperado um JSON com "known_people": ["Nome", ...].'
        ) from None
    return [name.strip() for name in people if name.strip()]


def seed_defaults(session: Session, known_people: Sequence[str] = ()) -> None:
    categories = {c.name: c for c in session.scalars(select(Category))}
    for name, kind in DEFAULT_CATEGORIES:
        if name not in categories:
            categories[name] = Category(name=name, kind=kind)
            session.add(categories[name])
        else:
            categories[name].kind = kind
    session.flush()

    existing = {rule.name: rule for rule in session.scalars(select(Rule))}
    for name, conditions, category_name, priority, needs_review in DEFAULT_RULES:
        actions: dict[str, Any] = {"set_category": str(categories[category_name].id)}
        if needs_review:
            actions["needs_review"] = True
        _upsert_rule(session, existing, name, priority, conditions, actions)

    _sync_known_people_rule(session, existing, categories, known_people)
    session.commit()


def _upsert_rule(
    session: Session,
    existing: dict[str, Rule],
    name: str,
    priority: int,
    conditions: list[dict[str, str]],
    actions: dict[str, Any],
) -> Rule:
    rule = existing.get(name)
    if rule is None:
        rule = Rule(name=name, priority=priority, conditions=conditions, actions=actions)
        session.add(rule)
        existing[name] = rule
    else:
        rule.priority, rule.conditions, rule.actions = priority, conditions, actions
    return rule


def _sync_known_people_rule(
    session: Session,
    existing: dict[str, Rule],
    categories: dict[str, Category],
    known_people: Sequence[str],
) -> None:
    """Pessoas conhecidas vão para "A confirmar": o extrato não diz se é renda ou repasse."""
    names = sorted({normalize_text(person) for person in known_people if person.strip()})
    if not names:
        rule = existing.get(KNOWN_PEOPLE_RULE)
        if rule is not None:
            rule.is_active = False
        return
    pattern = "|".join(re.escape(name) for name in names)
    rule = _upsert_rule(
        session,
        existing,
        KNOWN_PEOPLE_RULE,
        5,
        [_text("description", "regex", f"(?:{pattern})")],
        {"set_category": str(categories[PENDING_CATEGORY].id), "needs_review": True},
    )
    rule.is_active = True
