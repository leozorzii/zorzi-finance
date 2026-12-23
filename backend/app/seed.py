"""Categorias e regras iniciais. Idempotente: pode rodar a cada inicialização.

O seed cria as categorias ausentes e preserva o tipo e a cor das existentes.
As regras padrão recebem atualizações pelo nome. Uma regra padrão
que o usuário editou (prioridade, condições ou ações) é reconhecida por `Rule.seed_signature` e
fica como está; as que ele não mexeu continuam recebendo as atualizações.

Dados pessoais (pessoas conhecidas) não ficam no código: vêm de `data/seed.json`, fora do git:
    {"known_people": ["NOME DA PESSOA", ...]}
"""

import hashlib
import json
import re
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.models.rule import CustomizedDefault
from app.services.text import normalize_text

FALLBACK_CATEGORY = "Outros"
INCOME_CATEGORY = "Renda"
TRANSFER_CATEGORY = "Transferência interna"
INVESTMENT_CATEGORY = "Investimento"
PENDING_CATEGORY = "A confirmar"

# (nome, kind, cor). A cor é o nome de um token do tema do front (`tag-1` a `tag-14`, definidos
# em frontend/src/index.css) ou `neutral`. O front nunca recebe um hex solto.
DEFAULT_CATEGORIES = [
    ("Transporte por app", "expense", "tag-1"),
    ("Delivery", "expense", "tag-7"),
    ("Alimentação", "expense", "tag-3"),
    ("Saúde", "expense", "tag-4"),
    ("Educação", "expense", "tag-12"),
    ("Lazer", "expense", "tag-5"),
    ("Barbearia", "expense", "tag-9"),
    ("Assinaturas", "expense", "tag-11"),
    ("Compras online", "expense", "tag-14"),
    ("Pix para pessoas", "expense", "tag-13"),
    (FALLBACK_CATEGORY, "expense", "neutral"),
    (INCOME_CATEGORY, "income", "tag-2"),
    (TRANSFER_CATEGORY, "transfer", "tag-8"),
    ("Repasse", "transfer", "tag-8"),
    (INVESTMENT_CATEGORY, "investment", "tag-6"),
    (PENDING_CATEGORY, "pending", "tag-10"),
]

KNOWN_PEOPLE_RULE = "Pessoas conhecidas (a confirmar)"


def _text(field: str, op: str, value: str) -> dict[str, str]:
    return {"field": field, "op": op, "value": value}


# (nome, condições, categoria, prioridade). Menor prioridade avalia primeiro.
# Em `regex`, o padrão é escrito sem acentos: o texto comparado já foi normalizado.
DEFAULT_RULES: list[tuple[str, list[dict[str, str]], str, int]] = [
    (
        "Investimentos (aplicação e resgate)",
        [_text("bank_type", "regex", r"^(APLICACAO|RESGATE) RDB")],
        INVESTMENT_CATEGORY,
        6,
    ),
    (
        # Boleto ao Banco Inter = provável pagamento da fatura do cartão Inter (transferência
        # interna). Ancorado no tipo e no nome inteiro: o Pix recebido "... - BANCO INTER (0077)"
        # não casa.
        "Boleto ao Banco Inter (fatura do cartão)",
        [
            _text("bank_type", "equals", "Pagamento de boleto efetuado"),
            _text("description", "regex", r"^BANCO INTER S A$"),
        ],
        TRANSFER_CATEGORY,
        7,
    ),
    (
        "Apps de transporte",
        [_text("description", "regex", r"\bUBER\b|^99 TECNOLOGIA")],
        "Transporte por app",
        10,
    ),
    ("Delivery", [_text("description", "regex", r"^99 FOOD|IFOOD|^IFD\*|RAPPI")], "Delivery", 15),
    (
        "Barbearia",
        [_text("description", "regex", r"\b(?:BARBEARIA|BARBEIRO|BARBER(?:SHOP)?)\b")],
        "Barbearia",
        20,
    ),
    (
        "Assinaturas",
        [_text("description", "regex", "spotify|netflix|youtube|disney|deezer")],
        "Assinaturas",
        30,
    ),
    (
        "Alimentação",
        [
            _text(
                "description",
                "regex",
                r"CANTINA|RESTAURANTE|LANCHONETE|PADARIA|SALGAD|FOOD TRUCK|HAMBURGUER|PIZZA|"
                r"CAFE|SORVETE|ACAI|SUPERMERCADO|MERCADO(?! PAGO| ?LIVRE\b)",
            )
        ],
        "Alimentação",
        40,
    ),
    (
        "Saúde",
        [
            _text(
                "description",
                "regex",
                r"FARMACIA|DROGARIA|LABORATORIO|ODONTO|DIAGNOS|CLINICA|HOSPITAL|SAUDE|"
                r"ACADEMIA|\bPROFIT\b|SUPLEMENT|LABIMED",
            )
        ],
        "Saúde",
        45,
    ),
    (
        "Educação",
        [_text("description", "regex", r"UNIVERSIDADE|FACULDADE|ESCOLA|COLEGIO|CURSO")],
        "Educação",
        50,
    ),
    (
        "Lazer",
        [_text("description", "regex", r"\bBAR\b|LOUNGE|CINEMA|CLUBE|BOATE|INGRESSO")],
        "Lazer",
        55,
    ),
    (
        "Compras online",
        [
            _text(
                "description",
                "regex",
                r"\bMERCADO ?LIVRE\b|MARKETPLACE|STRIPE|EBANX|SHOPEE|AMAZON|TIKTOK",
            )
        ],
        "Compras online",
        60,
    ),
    (
        # Pix enviado a uma pessoa: o banco marca com "(Transferência enviada)" ou com o CPF
        # mascarado. Só saídas: Pix recebido de pessoa é renda.
        "Pix para pessoas",
        [
            _text("description", "regex", r"\(TRANSFERENCIA ENVIADA\)|•••"),
            {"field": "amount", "op": "lt", "value": "0"},
        ],
        "Pix para pessoas",
        90,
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
    for name, kind, color in DEFAULT_CATEGORIES:
        if name not in categories:
            categories[name] = Category(name=name, kind=kind, color=color)
            session.add(categories[name])
    session.flush()

    existing = {rule.name: rule for rule in session.scalars(select(Rule))}
    customized = set(session.scalars(select(CustomizedDefault.name)))
    for name, conditions, category_name, priority in DEFAULT_RULES:
        if name in customized:
            continue
        actions: dict[str, Any] = {"set_category": str(categories[category_name].id)}
        _upsert_rule(session, existing, name, priority, conditions, actions)

    if KNOWN_PEOPLE_RULE not in customized:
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
    signature = _signature(priority, conditions, actions)
    rule = existing.get(name)
    if rule is None:
        rule = Rule(
            name=name,
            priority=priority,
            conditions=conditions,
            actions=actions,
            seed_signature=signature,
        )
        session.add(rule)
        existing[name] = rule
    elif rule.seed_signature is None or rule.seed_signature == _signature(
        rule.priority, rule.conditions, rule.actions
    ):
        # Regra que o seed gravou e ninguém mexeu (ou de antes da coluna existir): realinha.
        rule.priority, rule.conditions, rule.actions = priority, conditions, actions
        rule.seed_signature = signature
    # Senão o usuário editou a regra padrão: preserva a edição.
    return rule


def _signature(priority: int, conditions: Any, actions: Any) -> str:
    """Impressão digital estável do conteúdo de uma regra."""
    payload = json.dumps([priority, conditions, actions], sort_keys=True, ensure_ascii=True)
    return hashlib.sha256(payload.encode()).hexdigest()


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
        [_text("description", "regex", rf"(?<!\w)(?:{pattern})(?!\w)")],
        {"set_category": str(categories[PENDING_CATEGORY].id)},
    )
    rule.is_active = True
