"""Categorias e regras iniciais. Idempotente: pode rodar a cada inicialização.

A cada execução o seed cria o que falta e atualiza o que ainda é dele. Para saber se o usuário
mexeu, cada linha guarda uma impressão digital (`seed_signature`) do que o seed gravou: se o
conteúdo atual não bate mais com ela, a edição é do usuário e fica como está. Vale para o tipo e a
cor das categorias e para o conteúdo das regras padrão (reconhecidas por `Rule.seed_key`, então
renomear, reordenar, desativar ou excluir uma delas também é respeitado).

Dados pessoais (pessoas conhecidas e metas iniciais) não ficam no código: vêm de `data/seed.json`,
fora do git. As duas chaves são opcionais:
    {
      "known_people": ["NOME DA PESSOA", ...],
      "goals": [
        {"kind": "category", "category": "NOME DA CATEGORIA", "period": "week", "amount": "0.00"},
        {"kind": "total", "amount": "0.00"},
        {"kind": "saving", "amount": "0.00"}
      ]
    }
Cada meta é criada uma vez só, valendo a partir do período atual; depois quem manda é a tela. Uma
meta que cita uma categoria que não existe mais é pulada, com um aviso no log.
"""

import hashlib
import json
import logging
import re
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Category, Rule
from app.services.clock import today_in_sao_paulo
from app.services.goals import create_goal, find_goal
from app.services.text import normalize_text

logger = logging.getLogger("zorzi")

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


def _shop(pattern: str) -> list[dict[str, str]]:
    """Condições de um estabelecimento: o nome casa e não é um Pix RECEBIDO.

    Quem recebe um Pix de "RESTAURANTE X" está ganhando dinheiro (Renda), não gastando. Reembolso
    e estorno têm outro tipo no extrato e continuam na categoria da compra original.
    """
    return [
        _text("description", "regex", pattern),
        _text("bank_type", "regex", r"^(?!TRANSFERENCIA RECEBIDA)"),
    ]


# Nomes de barbearia. "BARB" solto casaria com sobrenomes (BARBOSA, BARBARA). BARBER, BARBEIRO e
# BARB sozinhos também podem ser gente: só valem se o Pix não for para uma pessoa.
_BARBERSHOP = (
    r"BARBEARIA|BARBER ?SHOP|"
    r"^(?!.*(•••|\(TRANSFERENCIA ENVIADA\))).*\b(BARBER|BARBEIRO|BARB)\b"
)

# (nome, condições, categoria, prioridade). Menor prioridade avalia primeiro.
# Em `regex`, o texto comparado já foi normalizado (maiúsculas, sem acentos). `\b` marca o começo ou
# o fim de uma palavra: sem ele, "UBER" casaria com "UBERLANDIA".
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
        # O Uber aparece como "UBER *TRIP", "UBERTRIP", "DL*UBERRIDES"...
        "Apps de transporte",
        _shop(r"\bUBER(TRIP|RIDES?|BR)?\b|^99 TECNOLOGIA"),
        "Transporte por app",
        10,
    ),
    ("Delivery", _shop(r"^99 FOOD|IFOOD|^IFD\*|RAPPI"), "Delivery", 15),
    ("Barbearia", _shop(_BARBERSHOP), "Barbearia", 20),
    ("Assinaturas", _shop("SPOTIFY|NETFLIX|YOUTUBE|DISNEY|DEEZER"), "Assinaturas", 30),
    (
        "Alimentação",
        # SALGADOS e SALGADERIA, mas não o sobrenome SALGADO; MERCADO, mas não Mercado Pago
        # (meio de pagamento) nem Mercado Livre (compras online), com ou sem espaço.
        _shop(
            r"CANTINA|RESTAURANTE|LANCHONETE|PADARIA|SALGAD(OS|INHO|ERIA)|FOOD TRUCK|HAMBURGUER|"
            r"PIZZA|CAFE|SORVETE|ACAI|SUPERMERCADO|MERCADO(?! ?(PAGO|LIVRE))"
        ),
        "Alimentação",
        40,
    ),
    (
        "Saúde",
        _shop(
            r"FARMACIA|DROGARIA|LABORATORIO|ODONTO|DIAGNOS|CLINICA|HOSPITAL|SAUDE|"
            r"ACADEMIA|\bPROFIT\b|SUPLEMENT|LABIMED"
        ),
        "Saúde",
        45,
    ),
    ("Educação", _shop(r"UNIVERSIDADE|FACULDADE|ESCOLA|COLEGIO|CURSO"), "Educação", 50),
    ("Lazer", _shop(r"\bBAR\b|LOUNGE|CINEMA|CLUBE|BOATE|INGRESSO"), "Lazer", 55),
    (
        "Compras online",
        _shop(r"MARKETPLACE|MERCADO ?LIVRE|STRIPE|EBANX|SHOPEE|AMAZON|TIKTOK"),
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


@dataclass(frozen=True)
class SeedGoal:
    kind: str
    period: str
    category: str | None  # nome da categoria, só na meta por categoria
    amount: Decimal


def load_goals(path: Path) -> list[SeedGoal]:
    """Lê `goals` do arquivo pessoal. Arquivo ou chave ausente = nenhuma meta.

    A mensagem de erro não repete o conteúdo: são valores pessoais e vão para o log.
    """
    if not path.exists():
        return []
    try:
        data: Any = json.loads(path.read_text(encoding="utf-8"))
        return [_seed_goal(item) for item in _list(data.get("goals", []))]
    except (ValueError, OSError, AttributeError, TypeError, KeyError, ArithmeticError):
        raise ValueError(
            f'{path.name} inválido em "goals": cada meta precisa de "kind" (category, total ou '
            'saving), "amount" em texto (ex.: "100.00") e, na de categoria, "category".'
        ) from None


def _list(value: Any) -> list[Any]:
    if not isinstance(value, list):
        raise ValueError
    return value


def _seed_goal(item: dict[str, Any]) -> SeedGoal:
    kind, period, amount = item["kind"], item.get("period", "month"), item["amount"]
    category = item["category"] if kind == "category" else None
    if (
        kind not in ("category", "total", "saving")
        or period not in (("week", "month") if kind == "category" else ("month",))
        or not isinstance(amount, str)  # número no JSON viraria float
        or not (kind != "category" or isinstance(category, str))
    ):
        raise ValueError
    value = Decimal(amount)
    if not 0 < value < Decimal("10000000000") or value != value.quantize(Decimal("0.01")):
        raise ValueError
    return SeedGoal(kind, period, category, value)


def seed_defaults(
    session: Session,
    known_people: Sequence[str] = (),
    goals: Sequence[SeedGoal] = (),
    today: date | None = None,
) -> None:
    categories = _sync_categories(session)

    existing = {
        rule.seed_key: rule
        for rule in session.scalars(select(Rule).where(Rule.seed_key.is_not(None)))
    }
    for name, conditions, category_name, priority in DEFAULT_RULES:
        actions: dict[str, Any] = {"set_category": str(categories[category_name].id)}
        _upsert_rule(session, existing, name, priority, conditions, actions)

    _sync_known_people_rule(session, existing, categories, known_people)
    session.commit()
    _add_missing_goals(session, categories, goals, today or today_in_sao_paulo())


def _sync_categories(session: Session) -> dict[str, Category]:
    """Cria e atualiza as categorias padrão. Devolve cada uma pelo nome original (`seed_key`).

    O nome atual é do usuário: o seed nunca o muda.
    """
    stored = list(session.scalars(select(Category)))
    by_key = {c.seed_key: c for c in stored if c.seed_key is not None}
    by_name = {normalize_text(c.name): c for c in stored}
    found: dict[str, Category] = {}
    for name, kind, color in DEFAULT_CATEGORIES:
        category = by_key.get(name)
        if category is None:
            category = by_name.get(normalize_text(name))
            if category is None:
                category = Category(name=name, seed_key=name, kind=kind, color=color)
                session.add(category)
                category.seed_signature = _fingerprint(kind, color)
            elif category.seed_key is None:
                category.seed_key = name
            else:
                # Uma padrão nova com o nome que o usuário deu a outra: as regras usam essa.
                found[name] = category
                continue
        found[name] = category
        if _category_is_untouched(category, kind, color):
            category.kind, category.color = kind, color
            category.seed_signature = _fingerprint(kind, color)
    session.flush()
    return found


def _add_missing_goals(
    session: Session,
    categories: dict[str, Category],
    goals: Sequence[SeedGoal],
    today: date,
) -> None:
    """Meta que já existiu (mesmo encerrada) é do usuário: o seed não mexe nela."""
    by_name = {normalize_text(c.name): c for c in session.scalars(select(Category))}
    for goal in goals:
        category_id = None
        if goal.category is not None:
            # A padrão vale pelo nome original, mesmo renomeada; as outras, pelo nome atual.
            category = categories.get(goal.category) or by_name.get(normalize_text(goal.category))
            if category is None:
                # Pode ter sido renomeada ou excluída na tela: não impede o app de iniciar.
                logger.warning('seed.json: uma meta de "goals" cita uma categoria que não existe.')
                continue
            if category.kind != "expense":
                raise ValueError('seed.json: "goals" cita uma categoria que não é de gasto.')
            category_id = category.id
        if find_goal(session, goal.kind, goal.period, category_id) is None:
            create_goal(
                session,
                kind=goal.kind,
                period=goal.period,
                category_id=category_id,
                amount=goal.amount,
                starts_on=today,
            )


def _category_is_untouched(category: Category, default_kind: str, default_color: str) -> bool:
    if category.seed_signature is None:
        # Gravada antes da coluna existir. Sem cor, é de um seed antigo que ainda não pintava as
        # categorias; com cor diferente da padrão, só pode ter sido editada.
        return category.color is None or (category.kind, category.color) == (
            default_kind,
            default_color,
        )
    return category.seed_signature == _fingerprint(category.kind, category.color)


def _upsert_rule(
    session: Session,
    existing: dict[str | None, Rule],
    name: str,
    priority: int,
    conditions: list[dict[str, str]],
    actions: dict[str, Any],
) -> Rule:
    rule = existing.get(name)
    if rule is None:
        rule = Rule(
            name=name,
            seed_key=name,
            priority=priority,
            conditions=conditions,
            actions=actions,
            seed_signature=_signature(priority, conditions, actions),
        )
        session.add(rule)
        existing[name] = rule
    elif rule_is_untouched(rule):
        rule.conditions, rule.actions = conditions, actions
        if not rule.priority_edited:
            rule.priority = priority
        sign_rule(rule)
    # Senão o usuário editou a regra padrão: preserva a edição.
    return rule


def rule_is_untouched(rule: Rule) -> bool:
    """O conteúdo ainda é o que o seed gravou? Sem assinatura = de antes da coluna existir."""
    return rule.seed_signature is None or rule.seed_signature == _signature(
        rule.priority, rule.conditions, rule.actions
    )


def sign_rule(rule: Rule) -> None:
    """Registra o conteúdo atual como sendo do seed."""
    rule.seed_signature = _signature(rule.priority, rule.conditions, rule.actions)


def _signature(priority: int, conditions: Any, actions: Any) -> str:
    """Impressão digital do conteúdo de uma regra."""
    return _fingerprint(priority, conditions, actions)


def _fingerprint(*parts: Any) -> str:
    """Hash estável de valores simples (os mesmos valores dão sempre o mesmo texto)."""
    payload = json.dumps(parts, sort_keys=True, ensure_ascii=True)
    return hashlib.sha256(payload.encode()).hexdigest()


def _sync_known_people_rule(
    session: Session,
    existing: dict[str | None, Rule],
    categories: dict[str, Category],
    known_people: Sequence[str],
) -> None:
    """Pessoas conhecidas vão para "A confirmar": o extrato não diz se é renda ou repasse."""
    names = sorted({normalize_text(person) for person in known_people if person.strip()})
    rule = existing.get(KNOWN_PEOPLE_RULE)
    if not names:
        if rule is not None:
            rule.is_active = False
            rule.seed_signature = None  # marca: quem desativou foi o seed, não o usuário
        return
    was_switched_off_by_seed = rule is not None and rule.seed_signature is None
    pattern = "|".join(re.escape(name) for name in names)
    rule = _upsert_rule(
        session,
        existing,
        KNOWN_PEOPLE_RULE,
        5,
        # Nome como palavra inteira: "ANA" não pode casar com "BANANA".
        [_text("description", "regex", rf"(?<!\w)(?:{pattern})(?!\w)")],
        {"set_category": str(categories[PENDING_CATEGORY].id)},
    )
    if was_switched_off_by_seed:
        rule.is_active = True
